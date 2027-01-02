/** Fraction of a turn for positive, finite weights. Scaling before summing
 * prevents overflow without changing the values reported to callers. */
export function turnFractions<T>(items:readonly T[],weight:(item:T)=>number) {
  const max=items.reduce((largest,item)=>Math.max(largest,weight(item)),0);
  const scaled=items.map(item=>weight(item)/max);
  const total=scaled.reduce((sum,value)=>sum+value,0);
  return scaled.map(value=>value/total);
}
