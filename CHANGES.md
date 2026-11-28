# JuanBrgy (merged): unsay nausab

Design + login/register restrictions gikan sa **JuanBrgy-Website**, gi-apply sa **JuanBrgy-main**.
Ang database, Supabase logic, ug functions **wala nausab**.

## Wala nausab (byte-for-byte parehas sa JuanBrgy-main)
- `schema.sql` (tables, RLS, triggers, blockchain, release_request, slot_counts)
- `config.js`
- Ang tibuok `<script>` logic ug HTML body sa: dashboard, chat, profile, certificates, medicines, released

## Nausab
| File | Unsa ang nausab |
|---|---|
| `app.css` | Gipulihan sa Website design system (fonts Bricolage Grotesque + Nunito Sans, navy/green, sidebar layout). Gi-keep ang tanang class name nga gigamit sa JS. |
| `app.js` | (1) `shell()` karon naay sidebar + topbar (parehas gihapon ang login guard ug admin check). (2) `register()` mo-pasa na sa `birthdate` ug `gender` sa user metadata. |
| `login.html`, `register.html` | Website layout + validation. |
| `index.html` | Website landing page, nga naka-base sa tinuod nga features sa JuanBrgy. |
| `dashboard.html`, `chat.html`, `profile.html`, `certificates.html`, `medicines.html`, `released.html` | `<head>` ra (fonts + lucide icons). |

## Bag-o nga files
- `auth-ui.js`: validation rules + show/hide password + submit handler (naggamit sa `login()` ug `register()` sa app.js)
- `landing.js`: navbar/scroll behavior sa landing page

## Login/register restrictions gikan sa Website
- Full name: labing menos 3 ka letra
- Email: valid format
- Password (register): 8+ ka characters, naay letter ug number; naay Confirm password
- Mobile: `09XXXXXXXXX` o `+639XXXXXXXXX`
- Birthdate: kinahanglan, dili future date
- Complete address ug Purok/Sitio: kinahanglan
- Terms checkbox: kinahanglan
- Login: ang password dili puwede blangko (dili gi-apply ang 8+ rule sa login para makasulod gihapon ang daan nga accounts)

## Mga nota
- Ang **Purok** gi-apil sa `address` ("Purok 3, Sample Street"), mao nga walay bag-ong column sa `profiles`.
- Ang **birthdate** ug **gender** gi-save sa user metadata sa Supabase Auth, dili sa `profiles` table.
- Ang **Profile photo** field sa Website wala gi-apil kay walay storage sa database.
- Ang validation kay sa browser ra. Ang tinuod nga seguridad (RLS, role guard) naa gihapon sa `schema.sql`.
- I-upload ang tanang files (apil ang `auth-ui.js` ug `landing.js`) sa GitHub, gawas sa `schema.sql` ug `SETUP.md` kung gusto.
