export const VIDEO_POLICY = {
  maxWidth: 640,
  maxHeight: 360,
  minHeight: 240,
  maxFrameRate: 15,
  microphoneEnabledOnJoin: false,
} as const;

export interface VideoCaptureConstraint {
  width: { ideal: number; max: number };
  height: { ideal: number; max: number; min: number };
  frameRate: { ideal: number; max: number };
}

export function videoCaptureConstraints(): VideoCaptureConstraint {
  return {
    width: { ideal: VIDEO_POLICY.maxWidth, max: VIDEO_POLICY.maxWidth },
    height: {
      ideal: VIDEO_POLICY.maxHeight,
      max: VIDEO_POLICY.maxHeight,
      min: VIDEO_POLICY.minHeight,
    },
    frameRate: {
      ideal: VIDEO_POLICY.maxFrameRate,
      max: VIDEO_POLICY.maxFrameRate,
    },
  };
}
