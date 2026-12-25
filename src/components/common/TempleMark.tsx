// Dấu chùa ở góc trên bên trái ảnh của thẻ (RV-28.5). Bài chưa gắn chùa thì không vẽ gì. Khung chứa phải là `relative`.
export const TempleMark = ({ name, className = "left-2.5 top-2.5" }: { name?: string; className?: string }) =>
	name ? (
		<span className={`pointer-events-none absolute z-10 rounded-full border border-[#F2C14E]/50 bg-[#1C130D]/90 px-2.5 py-1 text-xs font-bold leading-none text-[#FFE5A3] ${className}`} style={{ fontFamily: "'UTM Avo', sans-serif" }}>
			<span className="sr-only">Chùa </span>
			{name}
		</span>
	) : null;
