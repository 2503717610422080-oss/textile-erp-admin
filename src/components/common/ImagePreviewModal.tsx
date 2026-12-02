import { Modal } from './Modal';

export interface ImagePreviewModalProps {
  open: boolean;
  onClose: () => void;
  src: string;
  title: string;
  subtitle?: string;
}

export function ImagePreviewModal({
  open,
  onClose,
  src,
  title,
  subtitle,
}: ImagePreviewModalProps) {
  return (
    <Modal open={open} onClose={onClose} title={title} subtitle={subtitle} size="md">
      <div className="flex flex-col items-center justify-center rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] p-4">
        <img
          src={src}
          alt={title}
          className="max-h-[60vh] max-w-full rounded-lg object-contain"
        />
      </div>
    </Modal>
  );
}
