// Clase padre de todos los motores matemáticos. Encapsula configuración, caché y liberación de RAM.
export abstract class BaseEngine<TCfg extends object, TIn, TOut> {
  protected readonly cfg: Readonly<TCfg>;
  private readonly cache = new Map<string, TOut>();

  constructor(cfg: TCfg) {
    this.cfg = Object.freeze({ ...cfg });
  }

  abstract compute(input: TIn): TOut;

  protected memo(key: string, build: () => TOut): TOut {
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    const value = build();
    this.cache.set(key, value);
    return value;
  }

  public dispose(): void {
    this.cache.clear();
  }
}
