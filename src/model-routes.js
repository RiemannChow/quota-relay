export function buildModelRoutes(config) {
  const routes = new Map();
  const add = (name, strategy, candidates) => {
    if (!routes.has(name)) routes.set(name, { name, strategy: strategy ?? null, candidates: [] });
    const route = routes.get(name);
    if (strategy) route.strategy = strategy;
    for (const candidate of candidates) {
      const exists = route.candidates.some(
        (item) => item.accountId === candidate.accountId && item.model === candidate.model
      );
      if (!exists) route.candidates.push({ ...candidate });
    }
  };

  for (const account of config.accounts ?? []) {
    for (const model of account.models ?? []) add(model, null, [{ accountId: account.id, model }]);
  }
  for (const model of config.models ?? []) {
    const autoCandidates = routes.get(model.name)?.candidates ?? [];
    add(model.name, model.strategy, model.candidates?.length ? model.candidates : autoCandidates);
  }
  return routes;
}
