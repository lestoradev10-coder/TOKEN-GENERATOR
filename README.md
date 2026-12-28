# Al Ahdal Token System

## 1. Neon
1. Create a project at neon.tech.
2. Edit the two passwords in `schema.sql`, then run it in the SQL Editor.
3. Copy the connection string (Connect button).

Default logins if unchanged: Admin / Admin@2027, operator / Oper@123.

## 2. Vercel
1. Unzip and push the folder to a private GitHub repository.
2. Vercel > Add New > Project > import it. Framework preset: Other. No build command.
3. Add environment variables:
   - DATABASE_URL = Neon connection string
   - SESSION_SECRET = a random text of 32+ characters
4. Deploy. (CLI alternative: `npm i -g vercel`, `vercel`, add the variables with `vercel env add`, then `vercel --prod`.)

If you change a variable, redeploy.

## 3. Printer (80 mm thermal)
- Install the printer driver and set it as default; choose 80 mm roll paper.
- In the print dialog: Margins None, Scale 100%, Headers and footers off.
- For printing without the dialog on Windows, close Chrome, then start it with `--kiosk-printing`.

## Notes
- Token numbers restart for each selected date: female 10-49, male 50-100. When a range is full it continues at 110-149 (female) and 150-200 (male), and so on. Time is India time.
- Any login can create, print and view token details.
- Change a password: `UPDATE users SET password_hash=crypt('NewPass', gen_salt('bf')) WHERE username='Admin';`
- The admin table shows the latest 1000 matching tokens; Excel and PDF downloads contain what is shown.
