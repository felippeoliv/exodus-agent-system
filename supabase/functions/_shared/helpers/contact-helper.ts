// =============================================================================
// CONTACT HELPER - Operacoes com contatos
// =============================================================================

import type { Contact } from "../types/index.ts";
import { supabase } from "../supabase.ts";
import { logger } from "../logger.ts";

/** Interface para updates de contato */
interface ContactUpdates {
  updated_at: string;
  name?: string;
  email?: string;
  [key: string]: string | undefined;
}

/**
 * Busca ou cria contato
 * Atualiza nome/email se mudou
 *
 * @param businessId UUID do business
 * @param phone Telefone normalizado (+XXXXXXXXXXX)
 * @param name Nome do contato
 * @param email Email (opcional)
 * @returns Contact
 */
export async function getOrCreateContact(
  businessId: string,
  phone: string,
  name: string,
  email?: string,
): Promise<Contact> {
  // Busca existente
  const { data: existingContact } = await supabase
    .from("contacts")
    .select("*")
    .eq("business_id", businessId)
    .eq("phone", phone)
    .single();

  if (existingContact) {
    // Verifica se precisa atualizar
    const updates: ContactUpdates = { updated_at: new Date().toISOString() };

    if (existingContact.name !== name) {
      updates.name = name;
    }

    if (email && existingContact.email !== email) {
      updates.email = email;
    }

    // Atualiza se houve mudancas
    if (Object.keys(updates).length > 1) {
      await supabase
        .from("contacts")
        .update(updates)
        .eq("id", existingContact.id);

      logger.info("Contact updated", {
        data: {
          contactId: existingContact.id,
          updates: Object.keys(updates).filter((k) => k !== "updated_at"),
        },
      });

      return { ...existingContact, ...updates };
    }

    return existingContact;
  }

  // Cria novo contato
  const { data: newContact, error } = await supabase
    .from("contacts")
    .insert({
      business_id: businessId,
      phone,
      name,
      email: email || null,
      status: "active",
    })
    .select()
    .single();

  if (error) {
    logger.error("Failed to create contact", {
      data: {
        businessId,
        phone,
        error: error.message,
      },
    });
    throw error;
  }

  logger.success("Contact created", {
    data: {
      contactId: newContact.id,
      phone,
    },
  });

  return newContact;
}
