/**
 * The drawings of the video of a year (TASK-402, ADR-0336), in the script of
 * the video's page: `tracks`, `globe` and `rays` (their meaning is in
 * videoScene.ts). Plain ES2017 inside a template string, as videoPage.ts,
 * which puts it in its script: it reads nothing but its arguments.
 */
export const YEAR_SCRIPT = String.raw`
  // The runs of a set draw one after the other: each takes this share of
  // the set's time, and they start evenly over the rest.
  var RUN_SHARE = 0.3;
  // A line covers this much of the globe on each side of its middle, in
  // radians; the hero a little more.
  var REACH = 0.8;
  var HERO_REACH = 1.0;
  // The globe leans towards who looks at it.
  var LEAN = 0.35;
  // The lines leave their circles over this share of the way.
  var LEAVE = 0.4;
  // A line on the far side shows this much of itself.
  var FAR_SIDE = 0.3;
  var GOLDEN = Math.PI * (3 - Math.sqrt(5));
  var kept = {};

  function clamp(v) { return Math.min(1, Math.max(0, v)); }
  function ease(u) { return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }

  // A line of the scene in the circle at x, y of radius r.
  function placed(line, x, y, r) {
    var out = new Array(line.length);
    for (var i = 0; i < line.length; i += 2) {
      out[i] = x + line[i] / 1000 * r;
      out[i + 1] = y + line[i + 1] / 1000 * r;
    }
    return out;
  }

  // The whole set as a picture, drawn once for each size and colour.
  function pictureOf(scene, op) {
    var key = [op.set, op.r, op.color, op.width, op.opacity].join(" ");
    if (!kept[key]) {
      var side = Math.ceil(op.r * 2 + op.width * 4);
      var canvas = document.createElement("canvas");
      canvas.width = side;
      canvas.height = side;
      var g = canvas.getContext("2d");
      g.lineCap = "round";
      g.lineJoin = "round";
      g.lineWidth = op.width;
      g.strokeStyle = colorOf(scene, op.color);
      g.globalAlpha = op.opacity;
      scene.year.sets[op.set].lines.forEach(function (index) {
        stroke(g, placed(scene.year.lines[index], side / 2, side / 2, op.r), Infinity);
      });
      kept[key] = { canvas: canvas, side: side };
    }
    return kept[key];
  }

  function drawTracks(g, scene, op) {
    if (op.share >= 1) {
      var whole = pictureOf(scene, op);
      g.globalAlpha = op.alpha;
      g.drawImage(whole.canvas, op.x - whole.side / 2, op.y - whole.side / 2);
      return;
    }
    var lines = scene.year.sets[op.set].lines;
    var pens = [];
    g.strokeStyle = colorOf(scene, op.color);
    g.lineWidth = op.width;
    for (var i = 0; i < lines.length; i += 1) {
      var from = lines.length > 1 ? (i / (lines.length - 1)) * (1 - RUN_SHARE) : 0;
      var own = clamp((op.share - from) / (lines.length > 1 ? RUN_SHARE : 1));
      if (own <= 0) {
        continue;
      }
      var path = placed(scene.year.lines[lines[i]], op.x, op.y, op.r);
      var upTo = own >= 1 ? Infinity : own * lengthOf(path);
      g.globalAlpha = op.alpha * op.opacity;
      stroke(g, path, upTo);
      if (own < 1) {
        pens.push(pointAlong(path, upTo));
      }
    }
    g.globalAlpha = op.alpha;
    g.fillStyle = scene.colors.ink;
    pens.forEach(function (at) {
      g.beginPath();
      g.arc(at[0], at[1], op.width * 1.6, 0, 2 * Math.PI);
      g.fill();
    });
  }

  // A line laid on a globe of radius 1, its middle at a longitude and a
  // latitude, as x, y, z of each point: z towards who looks.
  function onGlobe(line, lon, lat, reach) {
    var out = new Array((line.length / 2) * 3);
    var cosLat = Math.cos(lat), sinLat = Math.sin(lat);
    var cosLon = Math.cos(lon), sinLon = Math.sin(lon);
    for (var i = 0; i < line.length; i += 2) {
      var u = line[i] / 1000, v = line[i + 1] / 1000;
      var away = Math.hypot(u, v);
      var angle = away * reach;
      var flat = away > 0 ? Math.sin(angle) / away : 0;
      // In front of who looks, then up to its latitude and round to its
      // longitude; y down, as on the canvas.
      var x = u * flat, y = v * flat, z = Math.cos(angle);
      var y1 = y * cosLat - z * sinLat;
      var z1 = y * sinLat + z * cosLat;
      var k = (i / 2) * 3;
      out[k] = x * cosLon + z1 * sinLon;
      out[k + 1] = y1;
      out[k + 2] = z1 * cosLon - x * sinLon;
    }
    return out;
  }

  // Every line of the sets that go on the globe, spread evenly over it.
  function globeOf(scene) {
    if (!kept.globe) {
      var lines = [];
      scene.year.sets.forEach(function (set) {
        if (set.cell !== null) {
          set.lines.forEach(function (index) {
            lines.push({ line: scene.year.lines[index], cell: set.cell });
          });
        }
      });
      lines.forEach(function (one, i) {
        var lat = Math.asin(1 - (2 * (i + 0.5)) / lines.length);
        one.at = onGlobe(one.line, i * GOLDEN, lat, REACH);
        one.leaves = ((i * 0.618034) % 1) * LEAVE;
      });
      var hero = scene.year.hero;
      kept.globe = {
        lines: lines,
        // It looks at who looks when the globe has turned by its spin.
        hero: hero === null
          ? null
          : onGlobe(scene.year.lines[hero.line], -hero.spin, LEAN, HERO_REACH)
      };
    }
    return kept.globe;
  }

  // The points of a line on the globe turned by spin, in pixels: [x, y, …],
  // and which of them are on the far side.
  function turned(at, op, cosSpin, sinSpin) {
    var count = at.length / 3;
    var path = new Array(count * 2);
    var far = new Array(count);
    var cosLean = Math.cos(LEAN), sinLean = Math.sin(LEAN);
    for (var i = 0; i < count; i += 1) {
      var x = at[i * 3], y = at[i * 3 + 1], z = at[i * 3 + 2];
      var x1 = x * cosSpin + z * sinSpin;
      var z1 = z * cosSpin - x * sinSpin;
      path[i * 2] = op.x + x1 * op.r;
      path[i * 2 + 1] = op.y + (y * cosLean + z1 * sinLean) * op.r;
      far[i] = z1 * cosLean - y * sinLean < 0;
    }
    return { path: path, far: far };
  }

  // The parts of a path on one side of the globe, in one stroke.
  function strokeSide(g, path, far, side) {
    var open = false;
    var any = false;
    g.beginPath();
    for (var i = 1; i < far.length; i += 1) {
      if (far[i] !== side) {
        open = false;
        continue;
      }
      if (!open) {
        g.moveTo(path[i * 2 - 2], path[i * 2 - 1]);
        open = true;
        any = true;
      }
      g.lineTo(path[i * 2], path[i * 2 + 1]);
    }
    if (any) {
      g.stroke();
    }
  }

  function drawGlobe(g, scene, op) {
    var globe = globeOf(scene);
    var cosSpin = Math.cos(op.spin), sinSpin = Math.sin(op.spin);
    var there = clamp((op.gather - 0.6) / 0.4);
    if (there > 0) {
      // The ball itself: a light on its shoulder, and its edge.
      var ball = g.createRadialGradient(
        op.x - op.r * 0.35, op.y - op.r * 0.45, op.r * 0.1, op.x, op.y, op.r
      );
      var ink = rgbOf(scene.colors.ink);
      ball.addColorStop(0, "rgba(" + ink + ", 0.12)");
      ball.addColorStop(1, "rgba(" + ink + ", 0.03)");
      g.globalAlpha = op.alpha * there;
      g.beginPath();
      g.arc(op.x, op.y, op.r, 0, 2 * Math.PI);
      g.fillStyle = ball;
      g.fill();
      g.globalAlpha = op.alpha * there * 0.7;
      g.strokeStyle = scene.colors.muted;
      g.lineWidth = 2;
      g.stroke();
    }
    g.strokeStyle = scene.colors.ink;
    g.lineWidth = op.width;
    globe.lines.forEach(function (one) {
      var u = ease(clamp((op.gather - one.leaves) / (1 - LEAVE)));
      var now = turned(one.at, op, cosSpin, sinSpin);
      if (u < 1) {
        var from = placed(one.line, one.cell.x, one.cell.y, one.cell.r);
        for (var i = 0; i < from.length; i += 1) {
          now.path[i] = from[i] + (now.path[i] - from[i]) * u;
        }
      }
      // The far side fades as the line lands on it.
      g.globalAlpha = op.alpha * op.opacity * (1 - (1 - FAR_SIDE) * u);
      strokeSide(g, now.path, now.far, true);
      g.globalAlpha = op.alpha * op.opacity;
      strokeSide(g, now.path, now.far, false);
    });
    if (globe.hero !== null && op.share > 0) {
      var path = turned(globe.hero, op, cosSpin, sinSpin).path;
      var upTo = op.share >= 1 ? Infinity : op.share * lengthOf(path);
      var width = scene.year.hero.width;
      g.globalAlpha = op.alpha;
      // A dark edge, so it stands out of the lines under it.
      g.strokeStyle = scene.colors.paper;
      g.lineWidth = width * 2;
      stroke(g, path, upTo);
      g.strokeStyle = scene.colors.accent;
      g.lineWidth = width;
      stroke(g, path, upTo);
      if (op.share < 1) {
        var pen = pointAlong(path, upTo);
        g.beginPath();
        g.arc(pen[0], pen[1], width * 1.3, 0, 2 * Math.PI);
        g.fillStyle = scene.colors.ink;
        g.fill();
      }
    }
  }

  function drawRays(g, scene, op) {
    var days = scene.year.days;
    var shown = days.length * op.share;
    g.lineCap = "butt";
    g.lineWidth = op.width;
    for (var i = 0; i < shown; i += 1) {
      var angle = (i / days.length) * 2 * Math.PI - Math.PI / 2;
      var grown = clamp((shown - i) / 12);
      var rest = days[i] <= 0;
      var out = op.inner + (rest ? op.width : (op.outer - op.inner) * days[i] * grown);
      g.globalAlpha = op.alpha * (rest ? 0.35 : 1);
      g.strokeStyle = rest ? scene.colors.muted : scene.colors.accent;
      g.beginPath();
      g.moveTo(op.x + Math.cos(angle) * op.inner, op.y + Math.sin(angle) * op.inner);
      g.lineTo(op.x + Math.cos(angle) * out, op.y + Math.sin(angle) * out);
      g.stroke();
    }
    g.lineCap = "round";
  }
`;
