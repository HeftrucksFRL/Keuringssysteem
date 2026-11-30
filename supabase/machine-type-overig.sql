-- Run before deploying the application that offers Overig.
alter type public.machine_type add value if not exists 'overig';
