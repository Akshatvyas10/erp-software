"use client"

import * as React from "react"
import { ScrollArea as ScrollAreaPrimitive } from "radix-ui"

import { cn } from "@/lib/utils"

interface ScrollAreaProps extends React.ComponentProps<typeof ScrollAreaPrimitive.Root> {
    viewportClassName?: string
    onViewportScroll?: React.UIEventHandler<HTMLDivElement>
    orientation?: "vertical" | "horizontal" | "both"
}

function ScrollArea({
    className,
    viewportClassName,
    onViewportScroll,
    orientation = "vertical",
    children,
    ...props
}: ScrollAreaProps) {
    return (
        <ScrollAreaPrimitive.Root
            data-slot="scroll-area"
            className={cn("relative overflow-hidden", className)}
            {...props}
        >
            <ScrollAreaPrimitive.Viewport
                data-slot="scroll-area-viewport"
                onScroll={onViewportScroll}
                className={cn(
                    "size-full rounded-[inherit] scroll-smooth transition-[color,box-shadow] outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-1",
                    orientation === "vertical" && "[&>div]:!block [&>div]:!w-full [&>div]:!min-w-0",
                    viewportClassName
                )}
            >
                {children}
            </ScrollAreaPrimitive.Viewport>
            {(orientation === "vertical" || orientation === "both") && <ScrollBar orientation="vertical" />}
            {(orientation === "horizontal" || orientation === "both") && <ScrollBar orientation="horizontal" />}
            <ScrollAreaPrimitive.Corner />
        </ScrollAreaPrimitive.Root>
    )
}

function ScrollBar({
    className,
    orientation = "vertical",
    ...props
}: React.ComponentProps<typeof ScrollAreaPrimitive.ScrollAreaScrollbar>) {
    return (
        <ScrollAreaPrimitive.ScrollAreaScrollbar
            data-slot="scroll-area-scrollbar"
            data-orientation={orientation}
            orientation={orientation}
            className={cn(
                "z-30 flex touch-none p-0.5 transition-colors select-none data-horizontal:h-2 data-horizontal:flex-col data-horizontal:border-t data-horizontal:border-t-transparent data-vertical:h-full data-vertical:w-2 data-vertical:border-l data-vertical:border-l-transparent",
                className
            )}
            {...props}
        >
            <ScrollAreaPrimitive.ScrollAreaThumb
                data-slot="scroll-area-thumb"
                className="relative flex-1 rounded-full bg-muted-foreground/30 transition-colors hover:bg-muted-foreground/55 dark:bg-slate-500/45 dark:hover:bg-slate-400/75"
            />
        </ScrollAreaPrimitive.ScrollAreaScrollbar>
    )
}

export { ScrollArea, ScrollBar }
