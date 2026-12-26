// Tám chặng của phần "Tiến trình 8 chặng" ở trang Bảo Tàng (RV-32.4). Nhà chùa đang soạn: khi mọi chặng đủ `chu`, `anh` và `nguon` thì phần
// này tự hiện, thiếu một chỗ thì cả phần ẩn (src/lib/ke-chuyen/tien-trinh.ts).
//
// Chỉ điền điều hai tài liệu của nhà chùa ghi rõ và không trái nhau (tasks/tong-hop-link-trong-sheet-22-12-2026.md mục 2.4, 2.5 ở repo admin).
// Còn trống ở cả 8 chặng: chu, cau, anh. Việc nối tên tượng trong tài liệu với slug dưới đây cần nhà chùa xác nhận (RV-32.3).
import type { ChangTienTrinh } from "@/lib/ke-chuyen/tien-trinh";

const TRONG = { chu: "", cau: "", anh: null };

export const TIEN_TRINH_BAO_TANG: ChangTienTrinh[] = [
	{
		...TRONG,
		so: "I",
		ten: "Khởi nguồn",
		thoiKy: "",
		tuong: [
			"duc_phat_thich_ca_mau_ni_dan_sinh_dung_tren_dau_than_long_vuong___thoi_hau_le_tp0008",
			"duc_phat_thich_ca_mau_ni_roi_nui_tuong_dau_rung_kho_hanh_huong_ve_song_ni_lien_thien_tp0004",
			"duc_phat_thich_ca_mau_ni_thanh_dao_phong_co_the_ky_18_tp0005",
		],
	},
	{
		// Tài liệu ghi thế kỷ 2–3, nhưng tên tượng Tỳ-Ni-Đa-Lưu-Chi ghi năm 594: để trống thời kỳ.
		// "Chùm Quán Thế Âm" chưa rõ là những tượng nào.
		...TRONG,
		so: "II",
		ten: "Du nhập",
		thoiKy: "",
		tuong: ["thien_su_ty_ni_da_luu_chi__so_to_thien_phai_ty_ni_da_luu_chi_594_tp0058"],
	},
	{
		...TRONG,
		so: "III",
		ten: "Đinh – Tiền Lê",
		thoiKy: "thế kỷ 10",
		tuong: ["quoc_su_khuong_viet_quoc_su_hai_trieu_dinh_tien_le_933_1011_tp0060", "de_thich_thien_chu_tuc_goi_vua_cha_ngoc_hoang_phong_co_the_ky_18_tp0065"],
	},
	{
		// Chưa rõ "Hộ Pháp" là tượng nào. Tam Thế Phật: một tài liệu đặt ở thời Lý, một ở thời Trần, nên chưa đặt vào chặng nào.
		...TRONG,
		so: "IV",
		ten: "Lý",
		thoiKy: "thế kỷ 11–13",
		tuong: [
			"thien-su-van-hanh-quoc-su-trieu-ly-938-1018-thay-vua-ly-cong-uan-tp0059",
			"ly_thanh_tong_vua_ly_thanh_tong_10231072_nhi_to_thien_phai_thao_duong_tp0085",
			"phat_ty_lo_gia_na_anh_sang_chua_lanh_noi_coi_ta_ba_tp0021",
		],
	},
	{
		...TRONG,
		so: "V",
		ten: "Trần",
		thoiKy: "thế kỷ 13–14",
		tuong: [
			"quan_am_bo_tat_huong_tich_tp0030",
			"tue_trung_thuong_si_cu_si_thien_gia_1230_1291___thay_cua_phat_hoang_tp0063",
			"bo_tat_van_thu_tri_tue_khai_mo_phap_hoi_dai_thua_tp0022",
			"bo_tat_pho_hien_hanh_nguyen_tron_day_tp0023",
		],
	},
	{
		// Tài liệu còn hỏi có tách chặng này không. A Di Đà ở Bảo Tàng có bốn tượng, chưa rõ tượng nào; chuông chưa có trang.
		...TRONG,
		so: "VI",
		ten: "Lê – Mạc – Nguyễn",
		thoiKy: "",
		tuong: [
			"dia_tang_bo_tat_phong_co_nghe_thuat_tac_tuong_phat_giao_mien_nam_tp0038",
			"tieu_dien_dai_sy_phong_co_nghe_thuat_tac_tuong_phat_giao_mien_nam_tp0079",
			"thanh_tang_a_nan_nghe_thuat_tac_tuong_bao_ha_the_ky_18_tp0048",
			"thanh_tang_dai_ca_diep_nghe_thuat_tac_tuong_bao_ha_the_ky_18_tp0050",
		],
	},
	{
		// Chùa Một Cột: hai tài liệu ghi khác nhau về bên gây ra, nên khi viết chỉ ghi "bị phá hủy năm 1954".
		// Không dùng ảnh chùa Keo trong tài liệu: ảnh có bản quyền Magnum Photos.
		...TRONG,
		so: "VII",
		ten: "Pháp thuộc",
		thoiKy: "tới 1954",
		tuong: [],
	},
	{
		// Tài liệu đánh nhầm số chặng này là VII.
		...TRONG,
		so: "VIII",
		ten: "Hiện đại",
		thoiKy: "",
		tuong: [],
	},
];
