'use client';

import { useRef } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import { ArrowRight } from 'lucide-react';
import {
  useStudentMotion,
  useReveal,
  revealProps,
} from '@/features/dashboard/lib/studentHomeBrand';

/**
 * Same header language and scroll reveal as the guest homepage.
 */
export default function StudentHomeSection({
  eyebrow,
  title,
  description,
  href,
  linkLabel,
  children,
  className = '',
}) {
  const ref = useRef(null);
  const { animate } = useStudentMotion();
  const show = useReveal(ref, { animate, amount: 0.2 });

  return (
    <section ref={ref} className={`scroll-mt-24 ${className}`}>
      <motion.div
        {...revealProps(show, animate)}
        className="mb-6 flex flex-col gap-4 sm:mb-8 sm:flex-row sm:items-end sm:justify-between"
      >
        <div className="min-w-0">
          {eyebrow ? (
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[#3F5EB9]">
              {eyebrow}
            </p>
          ) : null}
          <h2 className="mt-1.5 text-2xl font-bold tracking-tight text-neutral-950 sm:text-3xl">
            {title}
          </h2>
          {description ? (
            <p className="mt-2 max-w-xl text-sm leading-relaxed text-neutral-600 sm:text-base">
              {description}
            </p>
          ) : null}
        </div>
        {href && linkLabel ? (
          <Link
            href={href}
            className="inline-flex min-h-11 shrink-0 items-center gap-2 rounded-xl border border-neutral-200 bg-white px-4 py-2.5 text-sm font-semibold text-neutral-800 shadow-sm transition-colors hover:border-[#3F5EB9]/40 hover:bg-[#E8EDF8]/50"
          >
            {linkLabel}
            <ArrowRight className="h-4 w-4" />
          </Link>
        ) : null}
      </motion.div>
      <motion.div {...revealProps(show, animate, 0.06)}>{children}</motion.div>
    </section>
  );
}
