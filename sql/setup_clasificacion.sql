-- Motor de clasificación unificado (alineado con ContabilidadMac):
-- 1. Añade id UUID (PK) y es_generica BOOLEAN a diccionario_categorias.
-- 2. Siembra las 13 reglas genéricas de fábrica como reglas editables/borrables.
-- 3. Unifica coincidencia: subcadena para genéricas, palabra completa (\y) para personalizadas,
--    ganando siempre el patrón más largo.
-- 4. Actualiza categorizar_movimiento_final, reprocesar_todo_diccionario y reprocesar_clasificacion.

ALTER TABLE public.diccionario_categorias
    ADD COLUMN IF NOT EXISTS id UUID NOT NULL DEFAULT gen_random_uuid();

ALTER TABLE public.diccionario_categorias
    ADD COLUMN IF NOT EXISTS es_generica BOOLEAN NOT NULL DEFAULT false;

-- Migrar PK de (patron) a (id) si todavía no está en id
DO $$
DECLARE
    pk_cols TEXT[];
BEGIN
    SELECT array_agg(a.attname::text ORDER BY array_position(c.conkey, a.attnum))
    INTO pk_cols
    FROM pg_constraint c
    JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = ANY(c.conkey)
    WHERE c.conrelid = 'public.diccionario_categorias'::regclass
      AND c.contype = 'p';

    IF pk_cols IS DISTINCT FROM ARRAY['id'] THEN
        ALTER TABLE public.diccionario_categorias DROP CONSTRAINT IF EXISTS diccionario_categorias_pkey;
        ALTER TABLE public.diccionario_categorias ADD PRIMARY KEY (id);
    END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS diccionario_categorias_user_lower_patron_uniq
    ON public.diccionario_categorias (user_id, lower(patron));

CREATE INDEX IF NOT EXISTS diccionario_categorias_user_id_idx
    ON public.diccionario_categorias (user_id);

-- Endurecer RLS en diccionario_categorias
DROP POLICY IF EXISTS "Los usuarios ven su diccionario" ON public.diccionario_categorias;
CREATE POLICY "Los usuarios ven su diccionario"
ON public.diccionario_categorias FOR SELECT
TO authenticated
USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Los usuarios pueden insertar en su diccionario" ON public.diccionario_categorias;
CREATE POLICY "Los usuarios pueden insertar en su diccionario"
ON public.diccionario_categorias FOR INSERT
TO authenticated
WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Los usuarios pueden modificar su diccionario" ON public.diccionario_categorias;
CREATE POLICY "Los usuarios pueden modificar su diccionario"
ON public.diccionario_categorias FOR UPDATE
TO authenticated
USING ((select auth.uid()) = user_id)
WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Los usuarios pueden borrar de su diccionario" ON public.diccionario_categorias;
CREATE POLICY "Los usuarios pueden borrar de su diccionario"
ON public.diccionario_categorias FOR DELETE
TO authenticated
USING ((select auth.uid()) = user_id);

-- Siembra única de las 13 reglas genéricas de fábrica para usuarios existentes
WITH usuarios AS (
    SELECT DISTINCT user_id FROM public.movimientos_bancarios WHERE user_id IS NOT NULL
    UNION
    SELECT DISTINCT user_id FROM public.diccionario_categorias WHERE user_id IS NOT NULL
),
semillas(patron, categoria, concepto_reducido) AS (
    VALUES
        ('NATURGY',        'Recibos',      'Gas Natural'),
        ('ENERGIA XXI',    'Recibos',      'Luz'),
        ('ENDESA',         'Recibos',      'Luz'),
        ('AJ.SANT CELONI', 'Recibos',      'Ayuntamiento'),
        ('MERCADONA',      'Alimentación', 'MERCADONA'),
        ('BONPREU',        'Alimentación', 'BONPREU'),
        ('BON PREU',       'Alimentación', 'BONPREU'),
        ('CONDIS',         'Alimentación', 'CONDIS'),
        ('EROSKI',         'Alimentación', 'EROSKI'),
        ('CAMPING',        'Ocio',         'Gastos viaje'),
        ('PARKING',        'Automóvil',    'Parking'),
        ('KIWOKO',         'Gastos LUA',   'KIWOKO'),
        ('FARMACIA',       'Salud',        'Farmacias')
)
INSERT INTO public.diccionario_categorias (user_id, patron, categoria, concepto_reducido, es_generica)
SELECT u.user_id, s.patron, s.categoria, s.concepto_reducido, true
FROM usuarios u
CROSS JOIN semillas s
WHERE NOT EXISTS (
    SELECT 1
    FROM public.diccionario_categorias d
    WHERE d.user_id = u.user_id
      AND lower(d.patron) = lower(s.patron)
);

-- Función auxiliar de coincidencia (exactamente igual que ClasificacionService.coincide en Mac)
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

    IF COALESCE(p_es_generica, false) THEN
        RETURN position(lower(p_patron) in lower(p_texto)) > 0;
    END IF;

    escapado := regexp_replace(p_patron, '([.^$*+?()\[\]{}\\|-])', '\\\1', 'g');
    prefijo := CASE WHEN left(p_patron, 1) ~* '[[:alnum:]]' THEN '\y' ELSE '' END;
    sufijo  := CASE WHEN right(p_patron, 1) ~* '[[:alnum:]]' THEN '\y' ELSE '' END;

    RETURN p_texto ~* (prefijo || escapado || sufijo);
END;
$$;

-- Trigger BEFORE INSERT: clasifica el movimiento con el diccionario del usuario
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
      AND public.coincide_regla_diccionario(NEW.movimiento, d.patron, d.es_generica)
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

-- Reprocesa TODOS los movimientos del usuario contra el diccionario actual
CREATE OR REPLACE FUNCTION public.reprocesar_todo_diccionario()
RETURNS void
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = public
AS $$
BEGIN
    UPDATE public.movimientos_bancarios m
    SET
        categoria = COALESCE(
            regla.categoria,
            CASE WHEN m.importe > 0 THEN 'Ingresos' ELSE 'Sin clasificar' END
        ),
        concepto_reducido = COALESCE(regla.concepto_reducido, m.movimiento)
    FROM (
        SELECT m2.id, r.categoria, r.concepto_reducido
        FROM public.movimientos_bancarios m2
        LEFT JOIN LATERAL (
            SELECT d.categoria, d.concepto_reducido
            FROM public.diccionario_categorias d
            WHERE d.user_id = m2.user_id
              AND public.coincide_regla_diccionario(m2.movimiento, d.patron, d.es_generica)
            ORDER BY length(d.patron) DESC, d.patron ASC
            LIMIT 1
        ) r ON true
    ) regla
    WHERE m.id = regla.id;
END;
$$;

-- Reprocesa solo los movimientos marcados como "Sin clasificar" (conservador)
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
              AND public.coincide_regla_diccionario(m2.movimiento, d.patron, d.es_generica)
            ORDER BY length(d.patron) DESC, d.patron ASC
            LIMIT 1
        ) r ON true
        WHERE m2.categoria = 'Sin clasificar'
    ) regla
    WHERE m.id = regla.id;
END;
$$;
