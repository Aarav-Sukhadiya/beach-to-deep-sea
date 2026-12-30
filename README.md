# Beach to deep sea

Run `./start.sh`, then scroll. Click the dots or press the left and right arrow keys to travel between viewpoints. It opens http://localhost:8082; Ctrl+C stops it. The page reloads itself when you change a file. Needs internet, because three.js loads from a CDN.

- `main.js`: settings at the top (how much coral, fish, seagrass…), and where everything stands
- `life.js`: shapes of the palms, corals, small fish, mantas and jellyfish
- `details.js`: extra scenery (beach plants, crabs, gulls, islands, kelp, turtles, whales, rock towers, glowing deep-sea life, wreck cargo), with its own amounts at the top
- `beyond.js`: everything past the wreck (whale skeleton, glowing garden, the overgrown temple and its waking pearl)
- `props.js`: the scanned models (treasure chest, statues, tropical plants, shells, rocks)
- `moments.js`: short scenes where animals, plants and light come together at each viewpoint (experimental)
- `lod.js`: draws only what is in view, with simpler versions of things further away
- `loading.js`: the rising water and progress shown while everything loads
- `tour.js`: the viewpoints, with their names, where the camera looks, and how long the scroll lingers
- `water.js`: water surface, colour by depth, caustics and light shafts
- `world.js`: sea floor height and the camera's route

Models and textures in `assets/` are from Poly Haven (CC0, free for any use), shrunk for the web.

The fish is BarramundiFish from the Khronos glTF sample models (CC0). `waternormals.jpg` comes from the three.js examples (MIT).
