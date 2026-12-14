ALTER TABLE public.candidates
  ADD COLUMN experience_level text
  CHECK (experience_level IN ('freshly_trained', 'experienced'));

GRANT SELECT (experience_level) ON public.candidates TO authenticated;
