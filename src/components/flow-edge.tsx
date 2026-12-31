import { BezierEdge, type EdgeProps, getBezierPath } from "@xyflow/react";

import type { FlowEdge } from "@/lib/flow";

export function FlowEdgeView(props: EdgeProps<FlowEdge>) {
  const [path] = getBezierPath(props);
  return (
    <>
      <BezierEdge {...props} />
      {props.data?.travellers?.map(({ key, delay }) => (
        <circle
          key={key}
          r={6}
          fill={String(props.style?.stroke)}
          className="traveller"
          style={{ offsetPath: `path("${path}")`, animationDelay: `${delay}ms` }}
        />
      ))}
    </>
  );
}
