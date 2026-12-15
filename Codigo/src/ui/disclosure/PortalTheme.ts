'use client';
import { createContext } from 'react';
import type { Sex } from '@/types/contracts';
export const PortalTheme = createContext<Sex | undefined>(undefined);
