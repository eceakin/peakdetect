// scene_manager.js - Saf sahne yoneticisi (DOM/Canvas yok).
// Sahne arayuzu: { name, enter(shared), exit(), onEvent(ev), update(dtMs), render(ctx) }

export function createSceneManager(shared = {}) {
  const scenes = new Map();
  let active = null;
  let pendingName = null;

  function switchTo(name) {
    if (!scenes.has(name)) {
      throw new Error(`Bilinmeyen sahne: ${String(name)}`);
    }
    if (active && active.name === name) {
      pendingName = null;
      return;
    }
    pendingName = name;
  }

  const sharedCtx = {
    ...(shared || {}),
    switchTo,
  };

  function register(scene) {
    if (!scene || typeof scene.name !== 'string' || scene.name.length === 0) {
      throw new Error('Sahne gecerli bir name alanina sahip olmalidir');
    }
    scenes.set(scene.name, scene);
  }

  function handleEvent(ev) {
    if (!active || typeof active.onEvent !== 'function') return;
    active.onEvent(ev);
  }

  function update(dtMs) {
    if (pendingName !== null) {
      const nextName = pendingName;
      pendingName = null;
      const nextScene = scenes.get(nextName);
      if (active && active !== nextScene && typeof active.exit === 'function') {
        active.exit();
      }
      if (active !== nextScene) {
        active = nextScene;
        if (typeof active.enter === 'function') {
          active.enter(sharedCtx);
        }
      }
    }
    if (!active || typeof active.update !== 'function') return;
    active.update(dtMs);
  }

  function render(ctx) {
    if (!active || typeof active.render !== 'function') return;
    active.render(ctx);
  }

  function getActiveName() {
    return active ? active.name : null;
  }

  return {
    register,
    switchTo,
    handleEvent,
    update,
    render,
    getActiveName,
  };
}
