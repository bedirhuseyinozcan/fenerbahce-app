export class DurableObject<TEnv = unknown> {
  protected ctx: unknown;
  protected env: TEnv;

  constructor(ctx: unknown, env: TEnv) {
    this.ctx = ctx;
    this.env = env;
  }
}
