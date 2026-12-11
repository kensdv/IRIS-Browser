import { app } from "electron";
import { BrowserBinaryResolver } from "./BrowserBinaryResolver";
import { SystemChromiumResolver } from "./SystemChromiumResolver";
import { BundledChromiumResolver } from "./BundledChromiumResolver";

export class BinarySelector {
  private resolver: BrowserBinaryResolver;

  constructor() {
    this.resolver = this.selectResolver();
  }

  private selectResolver(): BrowserBinaryResolver {
    const preferences: BrowserBinaryResolver[] = [
      new BundledChromiumResolver(),
      new SystemChromiumResolver()
    ];

    for (const resolver of preferences) {
      try {
        const path = resolver.resolve();
        console.log(`Using browser binary: ${resolver.getName()} at ${path}`);
        return resolver;
      } catch (error) {
        console.log(`${resolver.getName()} not available: ${(error as Error).message}`);
      }
    }

    throw new Error("No suitable browser binary found");
  }

  resolve(): string {
    return this.resolver.resolve();
  }

  getName(): string {
    return this.resolver.getName();
  }
}
