// =============================================================================
// PROVIDER REGISTRY - Registro centralizado de providers
// =============================================================================

import type { MessagingProvider, ProviderName } from "./types.ts";

/**
 * Registry singleton para gerenciar providers de mensageria.
 * Implementa o padrão Registry para descoberta e acesso aos adapters.
 */
class ProviderRegistry {
  private providers = new Map<ProviderName, MessagingProvider>();

  /**
   * Registra um provider no registry.
   * Chamado durante inicialização do módulo.
   */
  register(provider: MessagingProvider): void {
    if (this.providers.has(provider.name)) {
      console.warn(
        `Provider "${provider.name}" already registered, overwriting`,
      );
    }
    this.providers.set(provider.name, provider);
  }

  /**
   * Obtém um provider pelo nome.
   * @throws Error se provider não existir
   */
  get(name: ProviderName): MessagingProvider {
    const provider = this.providers.get(name);
    if (!provider) {
      throw new Error(
        `Provider "${name}" not registered. Available: ${
          this.list().join(", ")
        }`,
      );
    }
    return provider;
  }

  /**
   * Tenta obter um provider pelo nome, retorna null se não existir.
   */
  tryGet(name: ProviderName): MessagingProvider | null {
    return this.providers.get(name) || null;
  }

  /**
   * Detecta qual provider deve processar o webhook baseado no payload e headers.
   * Itera todos os providers registrados e retorna o primeiro que responde true.
   */
  detect(payload: unknown, headers: Headers): MessagingProvider | null {
    for (const provider of this.providers.values()) {
      if (provider.detect(payload, headers)) {
        return provider;
      }
    }
    return null;
  }

  /**
   * Lista nomes de todos os providers registrados.
   */
  list(): ProviderName[] {
    return [...this.providers.keys()];
  }

  /**
   * Verifica se um provider está registrado.
   */
  has(name: ProviderName): boolean {
    return this.providers.has(name);
  }

  /**
   * Retorna contagem de providers registrados.
   */
  count(): number {
    return this.providers.size;
  }
}

/** Instância singleton do registry */
export const registry = new ProviderRegistry();
