const json = (data, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "content-type": "application/json" },
  });

async function load(env, key) {
  const raw = await env.PLANS.get("coach:" + key);
  if (!raw) return [];
  try {
    const v = JSON.parse(raw);
    return Array.isArray(v) ? v : [];
  } catch {
    return [];
  }
}

const save = (env, key, plans) =>
  env.PLANS.put("coach:" + key, JSON.stringify(plans));

async function handleApi(request, env, url) {
  const key = request.headers.get("x-coach-key");
  if (!key) return json({ error: "Missing x-coach-key" }, 401);

  const parts = url.pathname.replace(/^\/api\/?/, "").split("/").filter(Boolean);
  if (parts[0] !== "plans") return json({ error: "Not found" }, 404);

  const id = parts[1];
  const action = parts[2];
  const method = request.method;
  const plans = await load(env, key);
  const now = () => new Date().toISOString();

  if (!id) {
    if (method === "GET") return json(plans);
    if (method === "POST") {
      let body = {};
      try { body = await request.json(); } catch {}
      const plan = {
        ...body,
        id: body.id || crypto.randomUUID(),
        createdAt: body.createdAt || now(),
        updatedAt: now(),
      };
      plans.unshift(plan);
      await save(env, key, plans);
      return json(plan, 201);
    }
    return json({ error: "Method not allowed" }, 405);
  }

  const idx = plans.findIndex((p) => p.id === id);
  if (idx === -1) return json({ error: "Plan not found" }, 404);

  if (!action) {
    if (method === "GET") return json(plans[idx]);
    if (method === "PUT") {
      let body = {};
      try { body = await request.json(); } catch {}
      plans[idx] = { ...plans[idx], ...body, id, updatedAt: now() };
      await save(env, key, plans);
      return json(plans[idx]);
    }
    if (method === "DELETE") {
      plans.splice(idx, 1);
      await save(env, key, plans);
      return json({ ok: true });
    }
    return json({ error: "Method not allowed" }, 405);
  }

  if (action === "progress" && method === "PUT") {
    let body = {};
    try { body = await request.json(); } catch {}
    plans[idx] = { ...plans[idx], done: body.done, updatedAt: now() };
    await save(env, key, plans);
    return json(plans[idx]);
  }

  if (action === "duplicate" && method === "POST") {
    const copy = { ...plans[idx], id: crypto.randomUUID(), createdAt: now(), updatedAt: now() };
    plans.unshift(copy);
    await save(env, key, plans);
    return json(copy, 201);
  }

  return json({ error: "Not found" }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith("/api/")) {
      return handleApi(request, env, url);
    }
    return env.ASSETS.fetch(request);
  },
};
