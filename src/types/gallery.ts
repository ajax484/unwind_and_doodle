import { z } from 'zod';

export type GallerySubmissionStatus = 'pending' | 'approved' | 'rejected';
export type GallerySubmissionSource = 'gallery_form' | 'review' | 'admin';

export interface GallerySubmissionItem {
  id: string;
  organizationId: string;
  productId: string | null;
  productName: string | null;
  productSlug: string | null;
  customerId: string | null;
  reviewId: string | null;
  firstName: string;
  caption: string | null;
  imageUrl: string;
  storagePath: string | null;
  permissionGranted: boolean;
  source: GallerySubmissionSource;
  status: GallerySubmissionStatus;
  moderationNote: string | null;
  moderatedAt: string | null;
  createdAt: string;
}

export const CreateGallerySubmissionSchema = z.object({
  firstName: z.string().trim().min(1, 'First name is required').max(60),
  caption: z.string().trim().max(240).optional().nullable(),
  productId: z.string().uuid().optional().nullable(),
  imageUrl: z.string().trim().min(1, 'Image is required'),
  storagePath: z.string().trim().optional().nullable(),
  permissionGranted: z.literal(true, {
    errorMap: () => ({
      message: 'Please confirm you grant permission to display your photo in the Colored by You gallery',
    }),
  }),
});

export type CreateGallerySubmissionInput = z.infer<typeof CreateGallerySubmissionSchema>;

export const ModerateGallerySubmissionSchema = z.object({
  action: z.enum(['approve', 'reject']),
  note: z.string().trim().max(500).optional().nullable(),
});

export type ModerateGallerySubmissionInput = z.infer<typeof ModerateGallerySubmissionSchema>;
