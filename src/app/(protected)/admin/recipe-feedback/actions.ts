'use server';

import { revalidatePath } from 'next/cache';
import { requirePermission } from '@/lib/auth';
import { FeedbackError, reviewFeedback, submitFeedback } from '@/lib/recipe-feedback';

export async function sendRecipeFeedback(input: { recipeId: string; requestId: string; message: string }) {
  const user = await requirePermission('recipes.view');
  try {
    await submitFeedback(user, input);
    revalidatePath('/admin/recipe-feedback');
    return { error: '' };
  } catch (error) {
    if (error instanceof FeedbackError) return { error: error.message };
    throw error;
  }
}

export async function changeRecipeFeedback(_: { error: string }, form: FormData) {
  const user = await requirePermission('feedback.view');
  try {
    await reviewFeedback(user, {
      id: form.get('id'), revision: form.get('revision'),
      status: form.get('status'), message: form.get('resolution'),
    });
    revalidatePath('/admin/recipe-feedback', 'page');
    revalidatePath('/admin/recipe-feedback/[id]', 'page');
    return { error: '' };
  } catch (error) {
    if (error instanceof FeedbackError) return { error: error.message };
    throw error;
  }
}
