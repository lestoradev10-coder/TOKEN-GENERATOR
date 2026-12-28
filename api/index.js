import { neon } from '@neondatabase/serverless';
import crypto from 'node:crypto';

const sign = d => crypto.createHmac('sha256', process.env.SESSION_SECRET).update(d).digest('base64url');
const cookie = (v, age) => `s=${v}; HttpOnly; Secure; SameSite=Strict; Path=/; Max-Age=${age}`;
function session(req) {
  const [d, sig] = (req.headers.cookie?.match(/(?:^|; )s=([^;]+)/)?.[1] || '').split('.');
  if (!d || !sig) return null;
  const a = Buffer.from(sig), b = Buffer.from(sign(d));
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const u = JSON.parse(Buffer.from(d, 'base64url'));
  return u.exp > Date.now() ? u : null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  const out = (code, body) => res.status(code).json(body);
  try {
    if (!process.env.DATABASE_URL || !process.env.SESSION_SECRET) return out(500, { error: 'Server environment variables are missing' });
    const sql = neon(process.env.DATABASE_URL);
    const a = req.query.action, body = req.body || {};

    if (a === 'login' && req.method === 'POST') {
      const [u] = await sql`SELECT username, role FROM users WHERE username=${String(body.username || '')}
        AND password_hash = crypt(${String(body.password || '')}, password_hash)`;
      if (!u) { await new Promise(r => setTimeout(r, 800)); return out(401, { error: 'Wrong username or password' }); }
      const d = Buffer.from(JSON.stringify({ u: u.username, r: u.role, exp: Date.now() + 43200000 })).toString('base64url');
      res.setHeader('Set-Cookie', cookie(`${d}.${sign(d)}`, 43200));
      return out(200, { role: u.role });
    }
    if (a === 'logout') { res.setHeader('Set-Cookie', cookie('', 0)); return out(200, {}); }

    const user = session(req);
    if (!user) return out(401, { error: 'Please sign in' });
    if (a === 'me') return out(200, user);

    if (a === 'create' && req.method === 'POST') {
      const [name, mobile, place, date] = ['name', 'mobile', 'place', 'date'].map(k => String(body[k] || '').trim());
      if (!name || !place || !/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^\+?\d{7,15}$/.test(mobile))
        return out(400, { error: 'Enter name, a valid mobile number, place and date' });
      const gender = body.gender;
      if (gender !== 'male' && gender !== 'female') return out(400, { error: 'Select male or female' });
      // Female: 10-49, then 110-149, 210-249 ... Male: 50-100, then 150-200, 250-300 ...
      const male = gender === 'male';
      if (date < new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' }))
        return out(400, { error: 'Previous dates are not allowed' });
      const [, [t]] = await sql.transaction([
        sql`SELECT pg_advisory_xact_lock(hashtext(${date}::text))`,
        sql`INSERT INTO tokens(token_no,token_date,name,mobile,place,created_by,gender)
        SELECT g.n, ${date}::date, ${name.slice(0, 60)}::text, ${mobile}::text, ${place.slice(0, 60)}::text, ${user.u}::text, ${gender}::text
        FROM generate_series(10, 100000) AS g(n)
        WHERE CASE WHEN ${male}::boolean THEN (g.n % 100 >= 50 OR g.n % 100 = 0) ELSE g.n % 100 BETWEEN 10 AND 49 END
          AND NOT EXISTS (SELECT 1 FROM tokens x WHERE x.token_date = ${date}::date AND x.token_no = g.n)
        ORDER BY g.n LIMIT 1
        RETURNING id, token_no, name, mobile, place, to_char(token_date,'DD-MM-YYYY') AS date,
          to_char(created_at AT TIME ZONE 'Asia/Kolkata','HH12:MI AM') AS time`
      ]);
      return out(200, t);
    }
    if (a === 'find' && req.method === 'POST') {
      const [date, mobile, name] = ['date', 'mobile', 'name'].map(k => String(body[k] || '').trim());
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || (!mobile && !name))
        return out(400, { error: 'Enter the date and a mobile number or name' });
      const rows = await sql`SELECT token_no, name, mobile, place,
          to_char(token_date,'DD-MM-YYYY') AS date,
          to_char(created_at AT TIME ZONE 'Asia/Kolkata','HH12:MI AM') AS time
        FROM tokens WHERE token_date = ${date}::date
          AND (${mobile} = '' OR mobile = ${mobile})
          AND (${name} = '' OR strpos(lower(name), lower(${name})) > 0)
        ORDER BY token_no LIMIT 20`;
      return out(200, { rows });
    }
    if (a === 'attend' && req.method === 'POST') {
      const id = Number(body.id);
      if (!Number.isInteger(id) || ![true, false, null].includes(body.attended)) return out(400, { error: 'Invalid attendance change' });
      const [t] = await sql`UPDATE tokens SET attended = ${body.attended} WHERE id = ${id} RETURNING id`;
      return t ? out(200, {}) : out(404, { error: 'Token not found' });
    }
    if (a === 'list') {
      const day = v => /^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null;
      const from = day(req.query.date || req.query.from), to = day(req.query.date || req.query.to);
      const q = String(req.query.q || '');
      const status = ['yes', 'no', 'none'].includes(req.query.status) ? req.query.status : '';
      const rows = await sql`SELECT id, token_no, name, mobile, place, created_by, attended,
          to_char(token_date,'DD-MM-YYYY') AS date,
          to_char(created_at AT TIME ZONE 'Asia/Kolkata','HH12:MI AM') AS time
        FROM tokens WHERE (${from}::date IS NULL OR token_date >= ${from}::date)
          AND (${to}::date IS NULL OR token_date <= ${to}::date)
          AND (${q} = '' OR strpos(lower(name||' '||mobile||' '||place), lower(${q})) > 0)
          AND (${status} = '' OR ${status} = CASE WHEN attended THEN 'yes' WHEN NOT attended THEN 'no' ELSE 'none' END)
        ORDER BY id DESC LIMIT 1000`;
      // Counts cover the dates and search, whatever the status filter shows
      const [counts] = await sql`SELECT count(*)::int AS total, count(*) FILTER (WHERE attended)::int AS attended,
          count(*) FILTER (WHERE NOT attended)::int AS missed
        FROM tokens WHERE (${from}::date IS NULL OR token_date >= ${from}::date)
          AND (${to}::date IS NULL OR token_date <= ${to}::date)
          AND (${q} = '' OR strpos(lower(name||' '||mobile||' '||place), lower(${q})) > 0)`;
      return out(200, { rows, total: counts.total, attended: counts.attended, missed: counts.missed });
    }
    return out(404, { error: 'Unknown request' });
  } catch (e) {
    console.error(e);
    return out(500, { error: 'Database error. Check Vercel logs.' });
  }
}
