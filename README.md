# Black coupe in 3D

An unofficial 3D showcase of the BMW M8 Competition Coupé. Scrolling walks round the car in a studio, goes inside the cabin, and then turns the lights off for a night scene.

The car is modelled from scratch in code. There are no downloaded 3D models.

## Open it

Open `index.html` in a browser. Everything is inside that one file, so it needs no server and no internet connection.

## Build it

Needs [Node.js](https://nodejs.org).

```
npm install
npm run build        # page only
npm run build:car    # rebuild the car as well, takes a few minutes
```

## What is where

- `tools/` builds the car: `build-car.mjs` makes the body and wheels, `cabin.mjs` the interior.
- `src/` is the page: the 3D scene, materials, effects, text and styles.
- `index.html` is the finished website.

## Note

This project has no connection to BMW AG, which owns the BMW and M8 trademarks. The car follows the published dimensions but is an interpretation, so small details differ from the real one.
