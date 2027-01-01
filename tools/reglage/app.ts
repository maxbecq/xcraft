/** The page as a desktop app of its own (the user, 01/01: « en faire une appli autonome »): its icon, and the button to install or open it. */
interface Install { state(): Promise<string>; request(): Promise<string>; open?(): Promise<string> }
interface Desktop { install?: Install; app?: { dock: { setIcon(png: string): Promise<unknown> } } }

/** A model's block in its dashed click zone, over its selection ring. */
function icon(): string {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const shape = (fill: string, ...p: number[][]) => {
    g.fillStyle = fill;
    g.beginPath();
    for (const [x, y] of p) g.lineTo(x, y);
    g.fill();
  };
  g.fillStyle = '#0d2226';
  g.beginPath();
  g.roundRect(14, 14, 228, 228, 52);
  g.fill();
  g.strokeStyle = '#5fe0a0';
  g.lineWidth = 12;
  g.beginPath();
  g.ellipse(128, 168, 84, 42, 0, 0, Math.PI * 2);
  g.stroke();
  shape('#c9d3d6', [128, 66], [176, 90], [128, 114], [80, 90]);
  shape('#7d8b90', [80, 90], [128, 114], [128, 184], [80, 160]);
  shape('#4f5c61', [176, 90], [128, 114], [128, 184], [176, 160]);
  g.strokeStyle = '#e09a5f';
  g.lineWidth = 7;
  g.setLineDash([20, 12]);
  g.strokeRect(62, 48, 132, 150);
  return c.toDataURL('image/png');
}

export async function offerApp(button: HTMLButtonElement): Promise<void> {
  const claude = (window as { claude?: { use(n: string): Promise<unknown> } }).claude;
  const desktop = (await claude?.use('desktop')) as Desktop | null | undefined;
  if (desktop?.app) return void (await desktop.app.dock.setIcon(icon()));
  const install = desktop?.install;
  if (!install) return;
  const show = (state: string): void => {
    if (state === 'opened' || state === 'cancelled') return;
    const open = state === 'installed' && !!install.open;
    button.hidden = !open && state !== 'available';
    button.textContent = open ? "Ouvrir l'application" : "Installer l'application";
    button.onclick = () => void (open ? install.open!() : install.request()).then(show, console.error);
  };
  show(await install.state());
}
