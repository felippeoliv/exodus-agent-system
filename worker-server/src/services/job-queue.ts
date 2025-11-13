import { getRedisClient } from "./cache.js";
import { log } from "../utils/logger.js";

export interface ScrapingJob {
  id: string;
  task: string;
  url?: string;
  timeout?: number;
  callback_url?: string;
  status: "pending" | "processing" | "completed" | "failed";
  result?: any;
  error?: string;
  created_at: number;
  started_at?: number;
  completed_at?: number;
}

const JOB_PREFIX = "job:";
const JOB_QUEUE_KEY = "job_queue";
const JOB_TTL = 3600; // 1 hora

/**
 * Cria um novo job de scraping e adiciona à fila
 */
export async function createJob(
  task: string,
  url?: string,
  timeout?: number,
  callback_url?: string
): Promise<string> {
  const redis = getRedisClient();
  const jobId = `${Date.now()}-${Math.random().toString(36).substring(7)}`;

  const job: ScrapingJob = {
    id: jobId,
    task,
    url,
    timeout: timeout || 600000,
    callback_url,
    status: "pending",
    created_at: Date.now(),
  };

  // Salvar job no Redis
  await redis.set(`${JOB_PREFIX}${jobId}`, JSON.stringify(job), { ex: JOB_TTL });

  // Adicionar job à fila
  await redis.rpush(JOB_QUEUE_KEY, jobId);

  log.info("Job created and queued", { jobId, task: task.substring(0, 50) });

  return jobId;
}

/**
 * Busca próximo job da fila (FIFO)
 */
export async function getNextJob(): Promise<ScrapingJob | null> {
  const redis = getRedisClient();

  // Pop do primeiro job da fila
  const jobId = await redis.lpop(JOB_QUEUE_KEY);

  if (!jobId) {
    return null;
  }

  // Buscar dados do job
  const jobData = await redis.get(`${JOB_PREFIX}${jobId}`);

  if (!jobData) {
    log.warn("Job data not found", { jobId });
    return null;
  }

  const job: ScrapingJob = JSON.parse(jobData as string);

  // Atualizar status para processing
  job.status = "processing";
  job.started_at = Date.now();

  await redis.set(`${JOB_PREFIX}${jobId}`, JSON.stringify(job), { ex: JOB_TTL });

  return job;
}

/**
 * Busca status de um job
 */
export async function getJobStatus(jobId: string): Promise<ScrapingJob | null> {
  const redis = getRedisClient();

  const jobData = await redis.get(`${JOB_PREFIX}${jobId}`);

  if (!jobData) {
    return null;
  }

  return JSON.parse(jobData as string);
}

/**
 * Atualiza job como completado
 */
export async function completeJob(
  jobId: string,
  result: any
): Promise<void> {
  const redis = getRedisClient();

  const jobData = await redis.get(`${JOB_PREFIX}${jobId}`);

  if (!jobData) {
    log.warn("Job not found for completion", { jobId });
    return;
  }

  const job: ScrapingJob = JSON.parse(jobData as string);

  job.status = "completed";
  job.result = result;
  job.completed_at = Date.now();

  await redis.set(`${JOB_PREFIX}${jobId}`, JSON.stringify(job), { ex: JOB_TTL });

  log.success("Job completed", {
    jobId,
    execution_time_ms: job.completed_at - job.created_at,
  });
}

/**
 * Atualiza job como falhou
 */
export async function failJob(
  jobId: string,
  error: string
): Promise<void> {
  const redis = getRedisClient();

  const jobData = await redis.get(`${JOB_PREFIX}${jobId}`);

  if (!jobData) {
    log.warn("Job not found for failure", { jobId });
    return;
  }

  const job: ScrapingJob = JSON.parse(jobData as string);

  job.status = "failed";
  job.error = error;
  job.completed_at = Date.now();

  await redis.set(`${JOB_PREFIX}${jobId}`, JSON.stringify(job), { ex: JOB_TTL });

  log.error("Job failed", {
    jobId,
    error,
    execution_time_ms: job.completed_at - job.created_at,
  });
}

/**
 * Lista jobs (para debug/admin)
 */
export async function listJobs(limit: number = 10): Promise<ScrapingJob[]> {
  const redis = getRedisClient();

  // Buscar IDs da fila (sem remover)
  const jobIds = await redis.lrange(JOB_QUEUE_KEY, 0, limit - 1);

  const jobs: ScrapingJob[] = [];

  for (const jobId of jobIds) {
    const jobData = await redis.get(`${JOB_PREFIX}${jobId}`);
    if (jobData) {
      jobs.push(JSON.parse(jobData as string));
    }
  }

  return jobs;
}
