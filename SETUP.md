# JuanBrgy: Setup (Supabase + GitHub Pages)

## A. Supabase (database)
1. Adto sa https://supabase.com, i-click **Start your project** (taas nga tuo) ug mag-sign in (pwede GitHub account).
2. I-click **New project**. Ibutang ang Name: `JuanBrgy`, paghimo og **Database password** (i-save), Region: **Southeast Asia (Singapore)**. I-click **Create new project** ug paghulat ~2 minutos.
3. Sa wala nga sidebar, i-click ang **SQL Editor** (icon nga `>_`), dayon **New query**.
4. Ablihi ang `schema.sql`, i-copy ang TANANG sulod, i-paste sa editor, dayon i-click ang green **Run** (ubos nga tuo). Dapat "Success. No rows returned".
5. Sa wala nga sidebar: **Authentication** > **Sign In / Providers** > i-click **Email**. I-OFF ang **Confirm email** ug i-click **Save**. (Para dili na kinahanglan og email confirmation sa demo.)
6. Kuhaa ang keys: **Project Settings** (gear icon sa ubos nga wala) > **API Keys**. I-copy ang **Project URL** (naa sa **Connect** button sa taas) ug ang **Publishable key** (`sb_publishable_...`).
   Kung mag-"Invalid API key" ang website, gamita na lang ang **anon** key sa **Legacy API keys** tab.
7. Ablihi ang `config.js` ug ilisi ang `YOUR_SUPABASE_URL` ug `YOUR_SUPABASE_ANON_KEY`. DILI gyud i-butang ang `secret` / `service_role` key.

## B. Himoon ang imong account nga Staff (admin)
1. Sa website, mag-register una gamit ang imong email.
2. Sa Supabase: **SQL Editor** > **New query**, i-paste (ilisi ang email), dayon **Run**:
   `update public.profiles set role = 'admin' where email = 'imong-email@example.com';`
3. Mag-log out ug log in balik sa website. Makita na nimo ang Staff features.

## C. Upload sa GitHub
1. Ablihi ang repo `JuanBrgy-Website` sa github.com.
2. **Add file** (taas nga tuo, tapad sa green **Code**) > **Upload files**.
3. I-drag ang tanang files gawas sa `schema.sql` ug `SETUP.md` (pwede ra nga i-upload, wala'y sekreto).
4. I-click ang green **Commit changes**. Paghulat 1–2 ka minuto ug i-refresh ang https://jayays.github.io/JuanBrgy-Website/
