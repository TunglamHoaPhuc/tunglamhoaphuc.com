import { NoiDung404 } from '@/components/public/NoiDung404';

// 404 của trang trong nhóm (public): bố cục chung đã có Header và Footer, vẽ thêm lần nữa thì chồng hai lớp.
export default function NotFound() {
  return (
    <div className="min-h-screen bg-[#1C130D] text-[#e3d2c1] selection:bg-[#F2C14E] selection:text-black flex flex-col">
      <NoiDung404 />
    </div>
  );
}
