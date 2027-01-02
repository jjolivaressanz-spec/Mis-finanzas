-- Reclasificación manual puntual y notas personales en movimientos_bancarios:
-- 1. Añade columnas `nota` (TEXT) y `clasificacion_manual` (BOOLEAN NOT NULL DEFAULT false).
-- 2. Protege las filas con `clasificacion_manual = true` en el trigger BEFORE INSERT
--    (útil al restaurar backups) y en `reprocesar_todo_diccionario` / `reprocesar_clasificacion`.
-- 3. Añade RPC `reclasificar_movimiento_automatico(p_movimiento_id UUID)` para devolver un
--    apunte editado manualmente al motor automático del diccionario.
-- 4. Actualiza `obtener_snapshot_financiero()` para incluir `nota` y `clasificacion_manual`.

ALTER TABLE public.movimientos_bancarios
    ADD COLUMN IF NOT EXISTS nota TEXT;

ALTER TABLE public.movimientos_bancarios
    ADD COLUMN IF NOT EXISTS clasificacion_manual BOOLEAN NOT NULL DEFAULT false;

-- Trigger BEFORE INSERT: respeta clasificacion_manual = true (p. ej. al restaurar backups)
CREATE OR REPLACE FUNCTION public.categorizar_movimiento_final()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    resultado RECORD;
BEGIN
    IF COALESCE(NEW.clasificacion_manual, false)
       AND NEW.categoria IS NOT NULL
       AND btrim(NEW.categoria) <> '' THEN
        NEW.concepto_reducido := COALESCE(NULLIF(btrim(NEW.concepto_reducido), ''), NEW.movimiento);
        RETURN NEW;
    END IF;

    SELECT d.categoria, d.concepto_reducido INTO resultado
    FROM public.diccionario_categorias d
    WHERE (NEW.user_id IS NULL OR d.user_id = NEW.user_id)
      AND position(lower(d.patron) in lower(NEW.movimiento)) > 0
      AND (d.es_generica OR public.coincide_regla_diccionario(NEW.movimiento, d.patron, false))
    ORDER BY length(d.patron) DESC, d.patron ASC
    LIMIT 1;

    IF resultado IS NOT NULL THEN
        NEW.categoria := resultado.categoria;
        NEW.concepto_reducido := resultado.concepto_reducido;
    ELSE
        NEW.categoria := 'Sin clasificar';
        NEW.concepto_reducido := NEW.movimiento;
    END IF;

    IF NEW.importe > 0 AND NEW.categoria = 'Sin clasificar' THEN
        NEW.categoria := 'Ingresos';
    END IF;

    RETURN NEW;
END;
$$;

-- Reprocesado total: ignora movimientos con clasificacion_manual = true
CREATE OR REPLACE FUNCTION public.reprocesar_todo_diccionario()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    UPDATE public.movimientos_bancarios m
    SET
        categoria = nueva.categoria,
        concepto_reducido = nueva.concepto_reducido
    FROM (
        SELECT
            m2.id,
            COALESCE(
                r.categoria,
                CASE WHEN m2.importe > 0 THEN 'Ingresos' ELSE 'Sin clasificar' END
            ) AS categoria,
            COALESCE(r.concepto_reducido, m2.movimiento) AS concepto_reducido
        FROM public.movimientos_bancarios m2
        LEFT JOIN LATERAL (
            SELECT d.categoria, d.concepto_reducido
            FROM public.diccionario_categorias d
            WHERE d.user_id = m2.user_id
              AND position(lower(d.patron) in lower(m2.movimiento)) > 0
              AND (d.es_generica OR public.coincide_regla_diccionario(m2.movimiento, d.patron, false))
            ORDER BY length(d.patron) DESC, d.patron ASC
            LIMIT 1
        ) r ON true
        WHERE NOT COALESCE(m2.clasificacion_manual, false)
    ) nueva
    WHERE m.id = nueva.id
      AND NOT COALESCE(m.clasificacion_manual, false)
      AND (m.categoria IS DISTINCT FROM nueva.categoria
           OR m.concepto_reducido IS DISTINCT FROM nueva.concepto_reducido);
END;
$$;

-- Reprocesado conservador: ignora movimientos con clasificacion_manual = true
CREATE OR REPLACE FUNCTION public.reprocesar_clasificacion()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    UPDATE public.movimientos_bancarios m
    SET
        categoria = regla.categoria,
        concepto_reducido = regla.concepto_reducido
    FROM (
        SELECT m2.id, r.categoria, r.concepto_reducido
        FROM public.movimientos_bancarios m2
        JOIN LATERAL (
            SELECT d.categoria, d.concepto_reducido
            FROM public.diccionario_categorias d
            WHERE d.user_id = m2.user_id
              AND position(lower(d.patron) in lower(m2.movimiento)) > 0
              AND (d.es_generica OR public.coincide_regla_diccionario(m2.movimiento, d.patron, false))
            ORDER BY length(d.patron) DESC, d.patron ASC
            LIMIT 1
        ) r ON true
        WHERE m2.categoria = 'Sin clasificar'
          AND NOT COALESCE(m2.clasificacion_manual, false)
    ) regla
    WHERE m.id = regla.id;
END;
$$;

-- Devolver un movimiento concreto al motor automático del diccionario
CREATE OR REPLACE FUNCTION public.reclasificar_movimiento_automatico(p_movimiento_id UUID)
RETURNS TABLE (categoria TEXT, concepto_reducido TEXT)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    RETURN QUERY
    UPDATE public.movimientos_bancarios m
    SET
        clasificacion_manual = false,
        categoria = nueva.categoria,
        concepto_reducido = nueva.concepto_reducido
    FROM (
        SELECT
            m2.id,
            COALESCE(
                r.categoria,
                CASE WHEN m2.importe > 0 THEN 'Ingresos' ELSE 'Sin clasificar' END
            ) AS categoria,
            COALESCE(r.concepto_reducido, m2.movimiento) AS concepto_reducido
        FROM public.movimientos_bancarios m2
        LEFT JOIN LATERAL (
            SELECT d.categoria, d.concepto_reducido
            FROM public.diccionario_categorias d
            WHERE d.user_id = m2.user_id
              AND position(lower(d.patron) in lower(m2.movimiento)) > 0
              AND (d.es_generica OR public.coincide_regla_diccionario(m2.movimiento, d.patron, false))
            ORDER BY length(d.patron) DESC, d.patron ASC
            LIMIT 1
        ) r ON true
        WHERE m2.id = p_movimiento_id
    ) nueva
    WHERE m.id = nueva.id
    RETURNING m.categoria, m.concepto_reducido;
END;
$$;

-- Actualizar RPC de hidratación inicial con `nota` y `clasificacion_manual`
CREATE OR REPLACE FUNCTION public.obtener_snapshot_financiero()
RETURNS JSONB
LANGUAGE sql
STABLE
SECURITY INVOKER
SET search_path = public
AS $$
    SELECT jsonb_build_object(
        'cuentas', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', c.id,
                    'user_id', c.user_id,
                    'iban', c.iban,
                    'alias', c.alias,
                    'fecha_creacion', c.fecha_creacion
                )
                ORDER BY c.fecha_creacion ASC
            )
            FROM public.cuentas c
        ), '[]'::jsonb),
        'reglas', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', d.id,
                    'patron', d.patron,
                    'categoria', d.categoria,
                    'concepto_reducido', d.concepto_reducido,
                    'es_generica', d.es_generica,
                    'user_id', d.user_id
                )
                ORDER BY d.categoria ASC, d.patron ASC
            )
            FROM public.diccionario_categorias d
        ), '[]'::jsonb),
        'movimientos', COALESCE((
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', m.id,
                    'fecha', m.fecha,
                    'fecha_valor', m.fecha_valor,
                    'movimiento', m.movimiento,
                    'mas_datos', m.mas_datos,
                    'importe', m.importe,
                    'saldo', m.saldo,
                    'categoria', m.categoria,
                    'concepto_reducido', m.concepto_reducido,
                    'nota', m.nota,
                    'clasificacion_manual', m.clasificacion_manual,
                    'anyo', m.anyo,
                    'mes', m.mes,
                    'cuenta_id', m.cuenta_id
                )
                ORDER BY m.fecha ASC, m.id ASC
            )
            FROM public.movimientos_bancarios m
        ), '[]'::jsonb)
    );
$$;
