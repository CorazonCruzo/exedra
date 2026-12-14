import { PAGE } from './typeink.js';

// Match the blank reference to the typewriter canvas. Sampling two different
// reductions of the scan made the ink slider darken fibres between letters.
export function writingStock(scan) {
  const c = document.createElement('canvas');
  c.width = PAGE.W;
  c.height = PAGE.H;
  const g = c.getContext('2d', { alpha: false });
  g.drawImage(scan, 0, 0, c.width, c.height);
  // Keep the ivory tone and uneven fibres of the 1920 Bunin scan.
  g.fillStyle = 'rgba(255,230,198,.44)';
  g.fillRect(0, 0, c.width, c.height);
  // The exposed cuts have yellowed a little deeper than the body of the
  // sheet. Let the stain taper unevenly along each edge and overlap at corners.
  g.globalCompositeOperation = 'multiply';
  const { width: w, height: h } = c;
  function ageCut(x, y, dx, dy) {
    const wash = g.createLinearGradient(x, y, x + dx, y + dy);
    wash.addColorStop(0, 'rgba(159,98,40,.23)');
    wash.addColorStop(.12, 'rgba(159,98,40,.12)');
    wash.addColorStop(.45, 'rgba(159,98,40,.044)');
    wash.addColorStop(1, 'rgba(159,98,40,0)');
    g.fillStyle = wash;
    g.fillRect(0, 0, w, h);
  }
  ageCut(0, 0, 64, .47);
  ageCut(w, h, -88, -.65);
  ageCut(w, 0, -.75, 106);
  ageCut(0, h, .8, -76);
  return c;
}
