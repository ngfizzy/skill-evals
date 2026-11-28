export interface Runnable {
  run(): number | Promise<number>;
}
