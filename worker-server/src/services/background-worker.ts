import { getNextJob, completeJob, failJob } from "./job-queue.js";
import { executeScraping } from "./scraping-agent.js";
import { setCachedResult } from "./cache.js";
import { log } from "../utils/logger.js";

/**
 * Worker que processa jobs de scraping em background
 */
export async function startBackgroundWorker(): Promise<void> {
  log.info("🚀 Background worker started");

  // Loop infinito processando jobs
  while (true) {
    try {
      // Buscar próximo job (blocking pop com timeout de 5s)
      const job = await getNextJob();

      if (!job) {
        // Sem jobs, aguardar antes de tentar novamente
        await new Promise((resolve) => setTimeout(resolve, 1000));
        continue;
      }

      log.info("Processing job", {
        jobId: job.id,
        task: job.task.substring(0, 50),
      });

      try {
        // Executar scraping
        const result = await executeScraping({
          task: job.task,
          url: job.url,
          timeout: job.timeout,
        });

        // Salvar resultado
        await completeJob(job.id, result);

        // Salvar em cache também
        const cachePayload = { task: job.task, url: job.url };
        const cacheKey = `scraping:${Buffer.from(JSON.stringify(cachePayload)).toString("base64")}`;
        await setCachedResult(cacheKey, result, 3600);

        // Se tem callback URL, chamar webhook
        if (job.callback_url) {
          await callWebhook(job.callback_url, {
            job_id: job.id,
            status: "completed",
            result,
          });
        }

        log.success("Job completed successfully", {
          jobId: job.id,
          execution_time_ms: Date.now() - job.created_at,
        });
      } catch (error) {
        const errorMessage = (error as Error).message;

        // Marcar job como falhou
        await failJob(job.id, errorMessage);

        // Se tem callback URL, chamar webhook com erro
        if (job.callback_url) {
          await callWebhook(job.callback_url, {
            job_id: job.id,
            status: "failed",
            error: errorMessage,
          });
        }

        log.error("Job failed", {
          jobId: job.id,
          error: errorMessage,
          execution_time_ms: Date.now() - job.created_at,
        });
      }
    } catch (error) {
      log.error("Worker error", {
        error: (error as Error).message,
      });

      // Aguardar 5s antes de tentar novamente em caso de erro no worker
      await new Promise((resolve) => setTimeout(resolve, 5000));
    }
  }
}

/**
 * Chama webhook callback com resultado
 */
async function callWebhook(url: string, payload: any): Promise<void> {
  try {
    log.info("Calling webhook", { url });

    const response = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(payload),
    });

    if (!response.ok) {
      throw new Error(`Webhook failed: ${response.status} ${response.statusText}`);
    }

    log.success("Webhook called successfully", { url, status: response.status });
  } catch (error) {
    log.error("Webhook call failed", {
      url,
      error: (error as Error).message,
    });
  }
}
