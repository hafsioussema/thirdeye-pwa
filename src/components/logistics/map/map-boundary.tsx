"use client";

import * as React from "react";

/**
 * Around a map loaded on demand: if its code cannot load (offline before it was ever fetched) or the map crashes, only
 * the map goes (`fallback`), never the whole page.
 */
export class MapBoundary extends React.Component<{ children: React.ReactNode; fallback?: React.ReactNode; onError?: () => void }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch() {
    this.props.onError?.();
  }

  render() {
    return this.state.failed ? (this.props.fallback ?? null) : this.props.children;
  }
}
