// fruit_scene.js - Peak Slice yer tutucu sahnesi (G4'te doldurulacak).

const FRUIT_PLACEHOLDER_HINT = 'Peak Slice (yapım aşamasında) · Esc: menü · Space: ortala';

export function createFruitScene() {
  let shared = null;

  function enter(sharedCtx) {
    shared = sharedCtx;
    shared.aimMapper.recenter();
    shared.ui.setHint(FRUIT_PLACEHOLDER_HINT);
    shared.ui.setLastEvent('Peak Slice (yapım aşamasında)');
  }

  function exit() {
    // Yer tutucu sahnede temizlenecek kaynak yok
  }

  function onEvent(ev) {
    if (!shared) return;

    if (ev.type === 'menu') {
      shared.switchTo('menu');
    } else if (ev.type === 'recenter') {
      shared.aimMapper.recenter();
      shared.ui.setLastEvent('Ortalandı (Space)');
    }
  }

  function update() {
    // Yer tutucu sahne
  }

  function render(ctx) {
    if (!shared) return;
    const { width, height } = shared;

    ctx.fillStyle = '#0f172a';
    ctx.fillRect(0, 0, width, height);

    ctx.save();
    ctx.textAlign = 'center';
    ctx.fillStyle = '#38bdf8';
    ctx.font = 'bold 34px system-ui, sans-serif';
    ctx.fillText('Peak Slice – yapım aşamasında', width / 2, height / 2 - 14);

    ctx.fillStyle = '#cbd5e1';
    ctx.font = '18px system-ui, sans-serif';
    ctx.fillText('Esc: menü', width / 2, height / 2 + 28);
    ctx.restore();
  }

  return {
    name: 'fruit',
    enter,
    exit,
    onEvent,
    update,
    render,
  };
}
