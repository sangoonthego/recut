import { useTheme } from 'next-themes';
import { Toaster as Sonner } from 'sonner';

type ToasterProps = React.ComponentProps<typeof Sonner>;

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme = 'system' } = useTheme();

  return (
    <Sonner
      theme={theme as ToasterProps['theme']}
      className="toaster group"
      position="top-right"
      closeButton
      toastOptions={{
        classNames: {
          toast:
            'group toast group-[.toaster]:bg-surface group-[.toaster]:text-foreground group-[.toaster]:border-border-strong group-[.toaster]:shadow-md rounded-2xl p-4 font-medium text-sm flex items-center gap-2.5 pr-10',
          success:
            '!bg-surface !text-foreground !border-success/60 shadow-md',
          info:
            '!bg-surface !text-foreground !border-info/60 shadow-md',
          error:
            '!bg-surface !text-foreground !border-destructive/60 shadow-md',
          warning:
            '!bg-surface !text-foreground !border-warning/60 shadow-md',
          description: '!text-muted-foreground',
          actionButton:
            'group-[.toast]:bg-primary group-[.toast]:text-primary-foreground',
          cancelButton:
            'group-[.toast]:bg-muted group-[.toast]:text-muted-foreground',
          closeButton:
            '!left-auto !right-2.5 !top-1/2 !-translate-y-1/2 !bg-transparent hover:!bg-emerald-100/70 !text-emerald-700 hover:!text-emerald-950 !border-0 transition-colors cursor-pointer !opacity-100',
        },
      }}
      {...props}
    />
  );
};

export { Toaster };
