# Wykańczanie domu

Aplikacja do pilnowania kosztów wykańczania domu: budżet, koszty grupowane po pomieszczeniu, etapie, kategorii i wykonawcy, płatności w transzach, zdjęcia faktur, eksport do Excela.

React + Vite na GitHub Pages, baza i logowanie w Supabase, zdjęcia w Cloudinary.

**Repozytorium jest publiczne.** Nie zapisuj tu haseł, sekretnych kluczy, faktur ani kopii danych. Adres Supabase i klucz *publishable* mogą być jawne: danych pilnują reguły dostępu w bazie.

## Uruchomienie

1. Supabase, edytor SQL: uruchom po kolei pliki z `supabase/migrations/`.
2. Supabase, Authentication: wyłącz rejestrację nowych osób (*Allow new users to sign up*), a potem dodaj dwa konta (*Add user*, z hasłem i *Auto confirm*).
3. W edytorze SQL wpisz te konta na listę osób z dostępem:
   ```sql
   insert into public.members (user_id, name) select id, 'Imię' from auth.users where email = 'adres@example.com';
   ```
4. Funkcja zdjęć: `supabase functions deploy photos`. W ustawieniach *Edge Functions, Secrets* dodaj `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY` i `CLOUDINARY_API_SECRET`.
5. Utwórz plik `.env.production`:
   ```
   VITE_SUPABASE_URL=https://xxxx.supabase.co
   VITE_SUPABASE_KEY=sb_publishable_xxxx
   ```
6. GitHub, *Settings, Pages*: jako źródło wybierz *GitHub Actions*. Każda zmiana w gałęzi `main` publikuje aplikację.

## Praca nad kodem

- `npx vite --mode demo` uruchamia wersję z przykładowymi danymi, bez konta i bazy.
- `npm test` sprawdza obliczenia, `supabase/tests/run.sh` sprawdza bazę i reguły dostępu na lokalnym Postgresie.

## Kopie danych

Baza co niedzielę zapisuje kopię w tabeli `backups` (8 ostatnich). To nie chroni przed utratą całego projektu Supabase, dlatego aplikacja przypomina też o pobraniu pliku raz w tygodniu. Przywracanie w edytorze SQL **zastępuje wszystkie obecne dane**:

```sql
select private.restore_backup((select data from public.backups where id = 123));
-- albo z pobranego pliku:
select private.restore_backup($kopia$ ...treść pliku... $kopia$::jsonb);
```
