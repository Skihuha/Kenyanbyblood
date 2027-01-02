export const CLIPS = ['Idle', 'Wave', 'Talking', 'Pointing', 'Celebrating', 'Thinking', 'Blinking'] as const;
export type Clip = (typeof CLIPS)[number];
/** Shapes of the face that can be added on top of any clip, 0 to 1. */
export const FACES = ['Smile', 'Neutral', 'Happy', 'Surprised', 'Thinking', 'BrowsUp', 'MouthOpen', 'Blink_L', 'Blink_R'] as const;
export type Face = (typeof FACES)[number];
type P3 = [number, number, number];
export type Camera = { position: P3; target: P3; fov: number };
/** Ready-made camera positions. She is 1.65 metres tall, stands at 0,0,0 and faces +z. */
export const VIEWS = { full: { position: [0, 0.95, 4.3], target: [0, 0.83, 0], fov: 25 }, half: { position: [0, 1.32, 2.7], target: [0.02, 1.22, 0], fov: 22 }, face: { position: [0, 1.5, 1.9], target: [0, 1.47, 0], fov: 16 } } as const satisfies Record<string, Camera>;
export type Lights = { ambient?: number; key?: number; fill?: number; rim?: number; colour?: string };
export type SceneProps = {
  src: string; animation: Clip; loop: boolean; face?: Partial<Record<Face, number>>; scale: number; position: P3; rotation: number; view: keyof typeof VIEWS | Camera;
  lights: Lights; background?: string; shadow: boolean; still: boolean; run: boolean; onReady: () => void; onEnd?: (clip: Clip) => void; onLost: () => void; onSlow?: () => boolean;
};
