import { log } from "./logger.js";

/**
 * Simple mutex implementation to ensure only one scraping runs at a time
 * This prevents browser instance conflicts
 */
class Mutex {
  private queue: Array<() => void> = [];
  private locked = false;

  async acquire(): Promise<void> {
    if (!this.locked) {
      this.locked = true;
      log.info("Mutex acquired");
      return;
    }

    log.info("Waiting for mutex...", { queueSize: this.queue.length });

    return new Promise<void>((resolve) => {
      this.queue.push(resolve);
    });
  }

  release(): void {
    const next = this.queue.shift();
    if (next) {
      log.info("Mutex passed to next in queue", {
        remainingQueue: this.queue.length,
      });
      next();
    } else {
      this.locked = false;
      log.info("Mutex released");
    }
  }

  async runExclusive<T>(fn: () => Promise<T>): Promise<T> {
    await this.acquire();
    try {
      return await fn();
    } finally {
      this.release();
    }
  }
}

// Global mutex for browser access
export const browserMutex = new Mutex();
