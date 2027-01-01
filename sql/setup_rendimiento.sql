-- Optimización de rendimiento en Supabase (Mis-finanzas):
-- 1. Corrige `auth_rls_initplan` en `movimientos_bancarios` usando `(select auth.uid())` y `TO authenticated`.
-- 2. Elimina índices redundantes/no usados y añade índice óptimo para snapshot/ordenación.
-- 3. Acelera `coincide_regla_diccionario`, `categorizar_movimiento_final` y `reprocesar_*`
--    prefiltrando con `position(lower(patron) in lower(texto)) > 0` antes del regex.
-- 4. Crea RPC `obtener_snapshot_financiero()` para hidratar cuentas, reglas y movimientos
--    en un único round-trip HTTP comprimido (sin paginación de 1000 en 1000).

-- 1. Endurecer y optimizar RLS en movimientos_bancarios (evita reevaluar auth.uid() por fila)
DROP POLICY IF EXISTS "Los usuarios ven sus propios movimientos" ON public.movimientos_bancarios;
CREATE POLICY "Los usuarios ven sus propios movimientos"
ON public.movimientos_bancarios FOR SELECT
TO authenticated
USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Los usuarios pueden insertar sus movimientos" ON public.movimientos_bancarios;
CREATE POLICY "Los usuarios pueden insertar sus movimientos"
ON public.movimientos_bancarios FOR INSERT
TO authenticated
WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Los usuarios pueden modificar sus movimientos" ON public.movimientos_bancarios;
CREATE POLICY "Los usuarios pueden modificar sus movimientos"
ON public.movimientos_bancarios FOR UPDATE
TO authenticated
USING ((select auth.uid()) = user_id)
WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Los usuarios pueden borrar sus movimientos" ON public.movimientos_bancarios;
CREATE POLICY "Los usuarios pueden borrar sus movimientos"
ON public.movimientos_bancarios FOR DELETE
TO authenticated
USING ((select auth.uid()) = user_id);

-- 2. Limpiar índices redundantes o no usados y optimizar el principal
DROP INDEX IF EXISTS public.diccionario_categorias_user_id_idx;
DROP INDEX IF EXISTS public.idx_movimientos_fecha;
DROP INDEX IF EXISTS public.idx_movimientos_periodo;
DROP INDEX IF EXISTS public.cuentas_user_id_idx;

CREATE INDEX IF NOT EXISTS movimientos_bancarios_cuenta_id_idx
    ON public.movimientos_bancarios (cuenta_id);

CREATE INDEX IF NOT EXISTS movimientos_bancarios_user_fecha_id_idx
    ON public.movimientos_bancarios (user_id, fecha ASC, id ASC);

-- 3. Función de coincidencia con prefiltro C ultrarrápido antes de compilar regex
CREATE OR REPLACE FUNCTION public.coincide_regla_diccionario(
    p_texto TEXT,
    p_patron TEXT,
    p_es_generica BOOLEAN
)
RETURNS BOOLEAN
LANGUAGE plpgsql
IMMUTABLE
SET search_path = public
AS $$
DECLARE
    escapado TEXT;
    prefijo TEXT;
    sufijo TEXT;
BEGIN
    IF p_texto IS NULL OR p_patron IS NULL OR btrim(p_patron) = '' THEN
        RETURN false;
    END IF;

    -- Fast-path en C: si el patrón ni siquiera aparece como subcadena,
    -- es imposible que coincida por palabra completa.
    IF position(lower(p_patron) in lower(p_texto)) = 0 THEN
        RETURN false;
    END IF;

    IF COALESCE(p_es_generica, false) THEN
        RETURN true;
    END IF;

    escapado := regexp_replace(p_patron, '([.^$*+?()\[\]{}\\|-])', '\\\1', 'g');
    prefijo := CASE WHEN left(p_patron, 1) ~* '[[:alnum:]]' THEN '\y' ELSE '' END;
    sufijo  := CASE WHEN right(p_patron, 1) ~* '[[:alnum:]]' THEN '\y' ELSE '' END;

    RETURN p_texto ~* (prefijo || escapado || sufijo);
END;
$$;

-- Trigger BEFORE INSERT con prefiltro SQL directo (evita llamar PL/pgSQL en el 99% de reglas)
CREATE OR REPLACE FUNCTION public.categorizar_movimiento_final()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
DECLARE
    resultado RECORD;
BEGIN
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

-- Reprocesado total optimizado: prefiltra por subcadena en SQL y solo actualiza filas que cambiaron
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
    ) nueva
    WHERE m.id = nueva.id
      AND (m.categoria IS DISTINCT FROM nueva.categoria
           OR m.concepto_reducido IS DISTINCT FROM nueva.concepto_reducido);
END;
$$;

-- Reprocesado conservador optimizado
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
    ) regla
    WHERE m.id = regla.id;
END;
$$;

-- 4. RPC única de hidratación inicial (SECURITY INVOKER → respeta 100% RLS)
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
