
const express = require('express');
const crypto = require('crypto');
const { createClient } = require('@supabase/supabase-js');

const app = express();

app.use((req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
});

app.use(express.json({ limit: '32kb' }));
app.use(express.static('public'));

const PORT = process.env.PORT || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || 'MUDE-ESTA-SENHA-ADMIN';

const supabase = createClient(
  process.env.SUPABASE_URL,
  process.env.SUPABASE_KEY
);

function auth(req, res, next) {
  if (req.headers.authorization !== 'Bearer ' + ADMIN_TOKEN) {
    return res.status(401).json({ error: 'Acesso administrativo negado' });
  }
  next();
}

function state(x) {
  if (x.blocked) return 'blocked';
  if (!x.activatedAt) return 'pending';
  return Date.now() >= Date.parse(x.expiresAt) ? 'expired' : 'active';
}

function key() {
  return 'OTMZ-' + crypto.randomBytes(10).toString('hex')
    .toUpperCase().match(/.{1,4}/g).join('-');
}

function fromDB(x) {
  return {
    id: x.id,
    client: x.client,
    days: x.days,
    key: x.key,
    createdAt: x.createdAt,
    activatedAt: x.activatedAt,
    expiresAt: x.expiresAt,
    blocked: x.blocked
  };
}

app.get('/api/health', (req, res) => {
  res.json({ online: true, service: 'TERMINATOR OTMZ License API' });
});

app.post('/api/validate', async (req, res) => {
  try {
    const { data, error } = await supabase.from('licenses')
      .select('*')
      .eq('key', String(req.body.key || '').trim().toUpperCase())
      .maybeSingle();

    if (error) throw error;
    if (!data) return res.status(403).json({ valid: false, message: 'KEY NÃO ENCONTRADA' });
    if (data.blocked) return res.status(403).json({ valid: false, message: 'KEY BLOQUEADA PELO ADMIN' });

    let x = fromDB(data);

    if (!x.activatedAt) {
      x.activatedAt = new Date().toISOString();
      x.expiresAt = new Date(Date.now() + x.days * 86400000).toISOString();

      const { error: updateError } = await supabase.from('licenses')
        .update({ activatedAt: x.activatedAt, expiresAt: x.expiresAt })
        .eq('id', x.id);

      if (updateError) throw updateError;
    }

    if (Date.now() >= Date.parse(x.expiresAt)) {
      return res.status(403).json({ valid: false, message: 'KEY EXPIRADA' });
    }

    res.json({ valid: true, plan: x.days, expiresAt: x.expiresAt });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao validar KEY' });
  }
});

app.get('/api/licenses', auth, async (req, res) => {
  try {
    const { data, error } = await supabase.from('licenses')
      .select('*').order('createdAt', { ascending: false });

    if (error) throw error;
    res.json(data.map(x => ({ ...fromDB(x), status: state(fromDB(x)) })));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao buscar KEYS' });
  }
});

app.post('/api/licenses', auth, async (req, res) => {
  try {
    const days = Number(req.body.days);
    if (![7, 30, 365].includes(days)) {
      return res.status(400).json({ error: 'Plano inválido' });
    }

    const now = req.body.start === 'now' ? new Date().toISOString() : null;

    const x = {
      id: crypto.randomUUID(),
      client: String(req.body.client || '').slice(0, 60),
      days,
      key: key(),
      createdAt: new Date().toISOString(),
      activatedAt: now,
      expiresAt: now ? new Date(Date.now() + days * 86400000).toISOString() : null,
      blocked: false
    };

    const { error } = await supabase.from('licenses').insert({
      id: x.id,
      client: x.client,
      days: x.days,
      key: x.key,
      createdAt: x.createdAt,
      activatedAt: x.activatedAt,
      expiresAt: x.expiresAt,
      blocked: x.blocked
    });

    if (error) throw error;
    res.json(x);
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao criar KEY' });
  }
});

app.patch('/api/licenses/:id', auth, (req, res) => {
  res.status(400).json({ error: 'Operação inválida' });
});

app.patch('/api/licenses/:id/block', auth, async (req, res) => {
  try {
    const { data, error } = await supabase.from('licenses')
      .update({ blocked: !!req.body.blocked })
      .eq('id', req.params.id).select().maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Key não encontrada' });
    res.json(fromDB(data));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao bloquear KEY' });
  }
});

app.patch('/api/licenses/:id/renew', auth, async (req, res) => {
  try {
    const { data, error } = await supabase.from('licenses')
      .select('*').eq('id', req.params.id).maybeSingle();

    if (error) throw error;
    if (!data) return res.status(404).json({ error: 'Key não encontrada' });

    const x = fromDB(data);
    const base = x.expiresAt && Date.parse(x.expiresAt) > Date.now()
      ? Date.parse(x.expiresAt) : Date.now();

    x.expiresAt = new Date(base + x.days * 86400000).toISOString();
    x.activatedAt = x.activatedAt || new Date().toISOString();

    const { data: updated, error: updateError } = await supabase.from('licenses')
      .update({
        expiresAt: x.expiresAt,
        activatedAt: x.activatedAt,
        blocked: false
      })
      .eq('id', x.id).select().single();

    if (updateError) throw updateError;
    res.json(fromDB(updated));
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao renovar KEY' });
  }
});

app.delete('/api/licenses/:id', auth, async (req, res) => {
  try {
    const { data, error } = await supabase.from('licenses')
      .delete().eq('id', req.params.id).select();

    if (error) throw error;
    if (!data.length) return res.status(404).json({ error: 'Key não encontrada' });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Erro ao excluir KEY' });
  }
});

app.listen(PORT, () => {
  console.log('TERMINATOR OTMZ API online na porta ' + PORT);
});"@supabase/supabase-js": "^2.121.0"
