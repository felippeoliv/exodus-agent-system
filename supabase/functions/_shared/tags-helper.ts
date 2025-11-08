// =============================================================================
// TAGS HELPER - Funções para gerenciar tags e contact_tags
// =============================================================================

import { supabase } from "./supabase.ts";
import type { ContactTag, Tag } from "@/types";

/**
 * Busca ou cria tag pelo nome
 * Slug é gerado automaticamente pelo trigger do banco
 */
export async function getOrCreateTag(
  businessId: string,
  tagName: string,
  options?: {
    color?: string;
    category?: string;
    description?: string;
  },
): Promise<Tag> {
  // Gerar slug manualmente para buscar (mesmo algoritmo do trigger)
  const slug = tagName
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "") // Remove acentos
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-");

  // Buscar tag existente
  const { data: existingTag } = await supabase
    .from("tags")
    .select("*")
    .eq("business_id", businessId)
    .eq("slug", slug)
    .single();

  if (existingTag) {
    return existingTag;
  }

  // Criar nova tag
  const { data: newTag, error } = await supabase
    .from("tags")
    .insert({
      business_id: businessId,
      name: tagName,
      color: options?.color || "#6B7280",
      category: options?.category,
      description: options?.description,
    })
    .select()
    .single();

  if (error) throw error;

  return newTag;
}

/**
 * Adiciona tag a um contato (idempotente)
 */
export async function addContactTag(
  contactId: string,
  tagId: string,
  addedBy?: string,
): Promise<ContactTag> {
  const { data, error } = await supabase
    .from("contact_tags")
    .insert({
      contact_id: contactId,
      tag_id: tagId,
      added_by: addedBy || "system",
    })
    .select()
    .single();

  // Se já existe, apenas retorna (ON CONFLICT é tratado pelo UNIQUE constraint)
  if (error && error.code === "23505") {
    // Duplicate key, buscar existente
    const { data: existing } = await supabase
      .from("contact_tags")
      .select("*")
      .eq("contact_id", contactId)
      .eq("tag_id", tagId)
      .single();

    if (existing) return existing;
  }

  if (error) throw error;

  return data;
}

/**
 * Remove tag de um contato
 */
export async function removeContactTag(
  contactId: string,
  tagId: string,
): Promise<boolean> {
  const { error } = await supabase
    .from("contact_tags")
    .delete()
    .eq("contact_id", contactId)
    .eq("tag_id", tagId);

  if (error) throw error;

  return true;
}

/**
 * Busca todas as tags de um contato (com informações da tag)
 */
export async function getContactTags(contactId: string): Promise<Tag[]> {
  const { data, error } = await supabase
    .from("contact_tags")
    .select(`
      tags (
        id,
        business_id,
        name,
        slug,
        color,
        category,
        description,
        created_at,
        updated_at
      )
    `)
    .eq("contact_id", contactId);

  if (error) throw error;

  // Flatten resultado (contact_tags retorna array de objetos com {tags: Tag[]})
  // Supabase pode retornar tags como array quando há múltiplas relações
  return (data?.flatMap((item: { tags: Tag | Tag[] }) =>
    Array.isArray(item.tags) ? item.tags : [item.tags]
  ).filter(Boolean) as Tag[]) || [];
}

/**
 * Busca contatos que têm determinadas tags
 * @param operator 'AND' (contato tem TODAS as tags) ou 'OR' (contato tem ALGUMA tag)
 */
export async function findContactsByTags(
  businessId: string,
  tagSlugs: string[],
  operator: "AND" | "OR" = "OR",
  limit = 100,
): Promise<string[]> {
  // Buscar IDs das tags
  const { data: tags } = await supabase
    .from("tags")
    .select("id")
    .eq("business_id", businessId)
    .in("slug", tagSlugs);

  if (!tags || tags.length === 0) return [];

  const tagIds = tags.map((t) => t.id);

  if (operator === "OR") {
    // Contatos que têm ALGUMA das tags
    const { data: contactTags } = await supabase
      .from("contact_tags")
      .select("contact_id")
      .in("tag_id", tagIds)
      .limit(limit);

    return [...new Set(contactTags?.map((ct) => ct.contact_id) || [])];
  } else {
    // Contatos que têm TODAS as tags (AND)
    // Query mais complexa: contar quantas tags cada contato tem
    const { data: result, error } = await supabase.rpc(
      "find_contacts_with_all_tags",
      {
        tag_ids: tagIds,
        required_count: tagIds.length,
        result_limit: limit,
      },
    );

    if (error) {
      // Se função não existir, fazer fallback com múltiplas queries
      console.warn("RPC find_contacts_with_all_tags not found, using fallback");
      return await findContactsByTagsFallback(tagIds, limit);
    }

    return result?.map((r: { contact_id: string }) => r.contact_id) || [];
  }
}

/**
 * Fallback para buscar contatos com AND sem função SQL
 */
async function findContactsByTagsFallback(
  tagIds: string[],
  limit: number,
): Promise<string[]> {
  // Buscar contatos da primeira tag
  const { data: firstTagContacts } = await supabase
    .from("contact_tags")
    .select("contact_id")
    .eq("tag_id", tagIds[0]);

  if (!firstTagContacts) return [];

  // Para cada contato, verificar se tem todas as outras tags
  const contactIds = firstTagContacts.map((ct) => ct.contact_id);
  const validContacts: string[] = [];

  for (const contactId of contactIds) {
    const { count } = await supabase
      .from("contact_tags")
      .select("*", { count: "exact", head: true })
      .eq("contact_id", contactId)
      .in("tag_id", tagIds);

    if (count === tagIds.length) {
      validContacts.push(contactId);
      if (validContacts.length >= limit) break;
    }
  }

  return validContacts;
}

/**
 * Busca todas as tags de um business com contagem de contatos
 */
export async function getTagsWithCount(
  businessId: string,
): Promise<Array<Tag & { contact_count: number }>> {
  const { data, error } = await supabase
    .from("contacts_by_tag")
    .select("*")
    .eq("business_id", businessId)
    .order("contact_count", { ascending: false });

  if (error) throw error;

  return data || [];
}

/**
 * Substitui todas as tags de um contato (remove antigas, adiciona novas)
 */
export async function replaceContactTags(
  contactId: string,
  businessId: string,
  tagNames: string[],
  addedBy?: string,
): Promise<Tag[]> {
  // Remover todas as tags atuais
  await supabase
    .from("contact_tags")
    .delete()
    .eq("contact_id", contactId);

  // Adicionar novas tags
  const tags: Tag[] = [];

  for (const tagName of tagNames) {
    const tag = await getOrCreateTag(businessId, tagName);
    await addContactTag(contactId, tag.id, addedBy);
    tags.push(tag);
  }

  return tags;
}
