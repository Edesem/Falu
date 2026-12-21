/** How near and how far the orbit camera may sit from its target (world units). The grass's far limit is built on the maximum. */
export const CAMERA_MIN_DISTANCE = 2.5;
export const CAMERA_MAX_DISTANCE = 45;

/** The camera's vertical field of view in degrees; the grass pads its chunk bounds for it. */
export const CAMERA_FOV = 42;

/** Where the camera starts, relative to the point it looks at (world units): 13 away, near enough to read the villagers as people. */
export const START_CAMERA_OFFSET = { x: -1.35, y: 8.1, z: 10.1 } as const;

/** How far the camera starts from the point it looks at. */
export const START_CAMERA_DISTANCE = Math.hypot(START_CAMERA_OFFSET.x, START_CAMERA_OFFSET.y, START_CAMERA_OFFSET.z);
