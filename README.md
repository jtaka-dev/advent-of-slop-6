# The World's Smallest Toy Factory

Day 6 entry for [Advent of AI Slop](https://advent-of-slop.quesma.com) — Goldberg's toy factory.

A six-stage Rube Goldberg machine on a single canvas, operated by three pets. Press **Open the factory**:

1. a striped ball rolls down a ramp into a row of toy dominoes,
2. the last domino tips a seesaw that fires a rubber duck,
3. the trampoline bounces it skyward while Philo (a large orange cat) provides lift with a hand fan,
4. Jinx (a grey-brown tabby) pops the balloon with one paw swipe — the balloon was a package,
5. Ivy (a very skinny brown-and-black dog), who was not invited, sprints in and pounces the package,
6. confetti, three honks, and the factory is open.

Then press **Run it again**. Two URLs for tinkerers: `#auto` starts the machine on load, and
`#shot=<seconds>` draws one frozen frame of the run without animating (that is how `public/preview.png`
was made).

## Sources

None. Everything on the page is drawn in code with canvas 2D — no pictures, libraries or frameworks were
added — the honks, pops and boings are synthesized with WebAudio oscillators, and the type is whatever
system font you already have.

## How it was made

- **Agent:** Claude Code
- **Model:** `qwen4-35b-a3b`, the model this session was configured with
- **Tokens:** not measured; the session did not report a count

The machine is scripted rather than simulated: every position is a pure function of elapsed seconds, so it
plays out identically every time and cannot jam. The pets were drawn to order — Jinx small and grey-striped,
Philo large and orange and content, Ivy long-legged and brown-and-black — because the brief asked for cameos.

## Commands

```sh
pnpm install
pnpm dev      # http://localhost:5173/
pnpm build    # typecheck and build to dist/
```