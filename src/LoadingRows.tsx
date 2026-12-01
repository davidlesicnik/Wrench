export function LoadingRows({ label, count = 3 }: { label: string, count?: number }) {
  return <div className="loading-rows" role="status">
    <span className="visually-hidden">{label}</span>
    <div aria-hidden="true">
      {Array.from({ length: count }, (_, index) => <div key={index} className="loading-row">
        <span className="loading-icon"/>
        <div className="loading-copy"><span/><span/></div>
        <span className="loading-end"/>
      </div>)}
    </div>
  </div>
}
