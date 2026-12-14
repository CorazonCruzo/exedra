// Weather runs in real seconds even when the room clock is accelerated.
// Each front moves in and out gradually, with longer breaks over the lake.
function ramp(a, b, x) {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
}

function front(t, period, start, end, fade) {
  const x = t % period;
  return ramp(start, start + fade, x) * (1 - ramp(end - fade, end, x));
}

export function weatherAt(t, season, preview, out) {
  const winter = season === 'winter';
  let storm;
  if (winter) storm = front(t, 266, 91, 164, 24);
  else if (season === 'autumn') storm = front(t, 196, 29, 115, 18);
  else if (season === 'spring') storm = front(t, 303, 86, 155, 19);
  else storm = front(t, 447, 142, 215, 21);

  let size = .5 + .5 * Math.sin(.092*t + .65*Math.sin(.043*t));
  if (preview === 'clear' || preview === 'wind') storm = 0;
  if (winter) {
    if (preview === 'blizzard') storm = 1;
    if (preview === 'fine' || preview === 'heavy') {
      size = preview === 'heavy' ? 1 : 0;
      storm = 0;
    }
    if (preview === 'clear') size = -1;
  } else if (preview === 'rain') storm = 1;

  const gust = .52 + .28*Math.sin(1.13*t) + .2*Math.sin(2.27*t + .46);
  const wind = preview === 'wind' ? .75 : .14 + .21*front(t, 56, 9, 33, 8) + .59*storm;
  out.x = storm;
  out.y = wind * (.46 + .60*gust);
  out.z = size;
}
