import { BezierEdge, type EdgeProps, getBezierPath } from "@xyflow/react";

import type { FlowEdge } from "@/lib/flow";

export function FlowEdgeView(props: EdgeProps<FlowEdge>) {
  const { appearDelay, travellers } = props.data ?? {};
  const [path] = getBezierPath(props);
  return (
    <>
      <g className={appearDelay && "appear"} style={{ animationDelay: appearDelay }}>
        <BezierEdge {...props} />
      </g>
      {travellers?.map(({ key, delay }) => (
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
