import { log } from "./logger.js";

/**
 * Simple mutex implementation to ensure only one scraping runs at a time
 * This prevents browser instance conflicts
 */
class Mutex {
  private queue: Array<() => void> = [];
  private locked = false;
  private readonly MUTEX_TIMEOUT = 720000; // 12 minutes (longer than request timeout)

  async acquire(): Promise<void> {
    if (!this.locked) {
      this.locked = true;
      log.info("Mutex acquired");
      return;
    }

    log.info("Waiting for mutex...", { queueSize: this.queue.length });

    return new Promise<void>((resolve, reject) => {
      // Set timeout to prevent infinite waiting
      const timeoutId = setTimeout(() => {
        // Remove from queue
        const index = this.queue.indexOf(resolve);
        if (index > -1) {
          this.queue.splice(index, 1);
        }
        reject(new Error("Mutex acquisition timeout - previous request may have failed to release lock"));
      }, this.MUTEX_TIMEOUT);

      // Wrapper to clear timeout when resolved
      const wrappedResolve = () => {
        clearTimeout(timeoutId);
        resolve();
      };

      this.queue.push(wrappedResolve);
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
