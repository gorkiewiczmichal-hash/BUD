-- Co niedzielę o 3:00 UTC zapisuje kopię danych w tabeli backups.
create extension if not exists pg_cron;
select cron.schedule('weekly-backup', '0 3 * * 0', 'select private.make_backup()');
