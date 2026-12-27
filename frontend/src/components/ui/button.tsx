import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import type { ComponentProps } from "react";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "t-press inline-flex shrink-0 items-center justify-center gap-2 rounded-control text-[0.9375rem] font-bold whitespace-nowrap select-none disabled:cursor-default disabled:opacity-60 [&_svg]:size-[1.125rem] [&_svg]:shrink-0",
  {
    variants: {
      variant: {
        default: "neu-key neu-amber bg-primary text-primary-foreground hover:bg-primary-hover",
        outline: "neu-key border border-input bg-transparent text-foreground hover:border-foreground hover:bg-raised",
        ghost: "text-soft hover:bg-raised hover:text-foreground",
        destructive: "border border-critical text-critical hover:bg-critical-tint",
        link: "h-auto! px-0! font-medium text-foreground link-line",
      },
      size: { default: "h-11 px-4", lg: "h-13 px-6 text-base", icon: "size-11" },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

type Props = ComponentProps<"button"> & VariantProps<typeof buttonVariants> & { asChild?: boolean };

export function Button({ className, variant, size, asChild, ...props }: Props) {
  const Comp = asChild ? Slot : "button";
  return <Comp data-slot="button" className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}
