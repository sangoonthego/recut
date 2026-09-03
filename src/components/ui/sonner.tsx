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
            'group toast group-[.toaster]:bg-emerald-50 group-[.toaster]:text-emerald-950 group-[.toaster]:border-emerald-200 group-[.toaster]:shadow-md rounded-2xl p-4 font-medium text-sm flex items-center gap-2.5 pr-10',
          success:
            '!bg-emerald-50 !text-emerald-950 !border-emerald-200 shadow-md',
          info:
            '!bg-blue-50 !text-blue-950 !border-blue-200 shadow-md',
          error:
            '!bg-red-50 !text-red-950 !border-red-200 shadow-md',
          warning:
            '!bg-amber-50 !text-amber-950 !border-amber-200 shadow-md',
          description: '!text-emerald-800/80',
          actionButton:
            'group-[.toast]:bg-emerald-600 group-[.toast]:text-white',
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
