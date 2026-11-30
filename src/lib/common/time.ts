export function secondsToMilliseconds(seconds: number): number {
  return seconds * MILLISECONDS_PER_SECOND;
}

export function millisecondsToSeconds(milliseconds: number): number {
  return milliseconds / MILLISECONDS_PER_SECOND;
}

const MILLISECONDS_PER_SECOND = 1_000;
