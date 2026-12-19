# 🌽 Pounce

A block coding editor that runs entirely in your browser. Snap blocks together, press the green flag, and watch the sprites on the stage move, talk and make sound. No install, no account, no server: it is static HTML, CSS and JavaScript.

Made with the Cob Software Foundation and the Pouce Foundation.

## What you can do

- **Build programs from blocks** in a dark workspace: motion, looks, sound, events, control, sensing, operators, variables and lists (about 100 blocks). Blocks are drawn as SVG, snap together with a live preview, nest inside C-shaped blocks, and accept other blocks in their inputs. Click a stack to run it (it glows while it runs).
- **Run it** on a 480 × 360 stage with the green flag. Sprites move, turn, say and think, switch costumes and backdrops, grow and shrink, respond to keys and the mouse, play sounds and broadcast messages to each other.
- **Variables and lists** with monitors on the stage (tick the box next to a variable to show it).
- **Sprites, costumes, backdrops and sounds.** Add sprites, upload your own images (PNG, JPEG, GIF, WebP, SVG) and sounds, or use the built-in mascot **Kernel** and six built-in sounds that are synthesized in the browser, so nothing is downloaded.
- **Save and open** projects as `.pounce` files (plain JSON). Your work is also kept in the browser's local storage, so a reload brings it back.
- Pan and zoom the workspace, undo and redo (`Ctrl+Z`), right-click a block to duplicate or delete it, drag blocks back onto the palette to throw them away.

## Run it

```sh
npm run dev      # http://localhost:8080   (ES modules need http://, not file://)
npm test         # Node 18+, no dependencies to install
npm run build    # copies src/ to dist/ for hosting (GitHub Pages does this in CI)
```

There is nothing to compile and no dependency to install.

## How it is built

```
src/
  index.html, css/pounce.css       the page (dark theme)
  js/blocks/                       the block engine (no DOM except render.js)
    defs.js                        every block: category, shape, labels, inputs; dropdown menus
    model.js                       scripts as plain data; pick up / drop / find / clone
    paths.js                       SVG path generators: hat, stack, cap, C, reporter, boolean
    layout.js                      sizes and positions of every part (pure, tested in Node)
    snap.js                        magnetic snapping rules (pure, tested in Node)
    render.js                      layout -> SVG
  js/runtime/                      the interpreter (pure JavaScript, no DOM)
    runtime.js                     targets, threads, a 30 FPS cooperative scheduler, input state
    interpreter.js                 what every block does
    values.js                      Scratch-style casting and comparison
    audio.js                       Web Audio engine (built-in sounds are synthesized)
  js/ui/                           workspace (drag, snap, edit), palette, stage, panels, app
  js/project.js                    the project format: save, load, validate
  js/assets/                       the Kernel mascot, backdrops and sound recipes (all original)
test/                              unit tests: blocks, runtime, project format
```

The interpreter runs each script as a generator, so `forever`, `repeat` and `wait` never freeze the page. Like the classic model, a loop hands control back at the end of an iteration only when something was drawn (or the frame budget is used up): `repeat 10 { move 10 steps }` animates over ten frames, while `repeat 1000 { change score by 1 }` finishes inside one.

## The `.pounce` file format (version 1)

UTF-8 JSON:

```jsonc
{
  "format": "pounce-project", "version": 1,
  "meta": { "title": "My game", "created": "...", "modified": "...", "editor": "Pounce 0.4" },
  "stage":   { "id": "stage", "name": "Stage", "costumes": [ /* backdrops */ ], "costume": 0,
               "sounds": [], "volume": 100, "variables": [], "lists": [], "scripts": [] },
  "sprites": [ { "id": "...", "name": "Kernel", "x": 0, "y": 0, "direction": 90, "size": 100,
                 "visible": true, "rotationStyle": "all around",
                 "costumes": [ { "name": "a", "data": "data:image/svg+xml;...", "width": 96, "height": 96, "cx": 48, "cy": 48 } ],
                 "sounds":   [ { "name": "Pop", "kind": "synth", "recipe": "pop" } ],
                 "variables": [ { "id": "v1", "name": "score", "value": 0 } ],
                 "lists": [],
                 "scripts": [ { "x": 40, "y": 30, "blocks": [
                   { "op": "event_whenflagclicked", "args": {}, "stacks": [] },
                   { "op": "control_repeat", "args": { "TIMES": 10 },
                     "stacks": [ [ { "op": "motion_movesteps", "args": { "STEPS": 10 }, "stacks": [] } ] ] } ] } ] } ],
  "monitors": [ { "kind": "var", "id": "v1", "visible": true } ],
  "selected": "<sprite id>"
}
```

A reporter in an input is a block object in `args`; a C block keeps one list per mouth in `stacks`. Imported sounds are `{ "kind": "audio", "data": "data:audio/...", "duration": 1.2 }`. Everything in a file is treated as untrusted when it is opened: block names are checked against the known list, images and sounds must be `data:` URLs of the allowed types, numbers are clamped, nesting depth and sizes are limited, and nothing from a file is ever inserted as HTML. Old, zip-based `.pounce` files from earlier Pounce versions (which compiled to Cob) cannot be opened.

## Privacy

Pounce runs locally. It makes no network requests and sends nothing anywhere; projects stay in your browser (local storage) and in the files you save. A Content-Security-Policy in `index.html` keeps it that way.

## Not affiliated

Pounce is an independent project. It is not affiliated with, endorsed by or sponsored by the Scratch Foundation, the Scratch Team or CodeTorch. "Scratch" is a trademark of the Scratch Foundation. Pounce's blocks, artwork (the Kernel mascot and the backdrops) and sounds are original.

## License

PolyForm Noncommercial License 1.0.0, see [LICENSE.md](LICENSE.md).
