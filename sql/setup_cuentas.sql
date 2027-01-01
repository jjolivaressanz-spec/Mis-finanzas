-- Cuentas reales (IBAN + alias) en lugar de una cifra de ahorro manual.
-- Los movimientos ya importados quedan con cuenta_id NULL hasta que se asignen desde la app.

CREATE TABLE IF NOT EXISTS public.cuentas (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    iban TEXT NOT NULL,
    alias TEXT NOT NULL,
    fecha_creacion TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    UNIQUE (user_id, iban)
);

CREATE INDEX IF NOT EXISTS cuentas_user_id_idx
    ON public.cuentas (user_id);

ALTER TABLE public.movimientos_bancarios
    ADD COLUMN IF NOT EXISTS cuenta_id UUID REFERENCES public.cuentas(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS movimientos_bancarios_cuenta_id_idx
    ON public.movimientos_bancarios (cuenta_id);

CREATE INDEX IF NOT EXISTS movimientos_bancarios_user_anyo_mes_idx
    ON public.movimientos_bancarios (user_id, anyo, mes);

CREATE INDEX IF NOT EXISTS movimientos_bancarios_user_cuenta_fecha_idx
    ON public.movimientos_bancarios (user_id, cuenta_id, fecha);

ALTER TABLE public.cuentas ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Los usuarios ven sus cuentas" ON public.cuentas;
CREATE POLICY "Los usuarios ven sus cuentas"
ON public.cuentas FOR SELECT
TO authenticated
USING ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Los usuarios insertan sus cuentas" ON public.cuentas;
CREATE POLICY "Los usuarios insertan sus cuentas"
ON public.cuentas FOR INSERT
TO authenticated
WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Los usuarios modifican sus cuentas" ON public.cuentas;
CREATE POLICY "Los usuarios modifican sus cuentas"
ON public.cuentas FOR UPDATE
TO authenticated
USING ((select auth.uid()) = user_id)
WITH CHECK ((select auth.uid()) = user_id);

DROP POLICY IF EXISTS "Los usuarios borran sus cuentas" ON public.cuentas;
CREATE POLICY "Los usuarios borran sus cuentas"
ON public.cuentas FOR DELETE
TO authenticated
USING ((select auth.uid()) = user_id);
