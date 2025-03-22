"use client";

import CitationTree from "@/components/citationTree/citationTree";

export default function SplitLayout({
    chatContent,
    citationTreeData,
    onCloseSplit,
}) {
    return (
        <div className="flex h-screen">
            <div className="w-2/3 relative">
                {chatContent}
            </div>

            <div className="w-1/3 overflow-y-auto bg-[#1E1E1E] text-white">
                {citationTreeData ? (
                    <CitationTree data={citationTreeData} />
                ) : (
                    <div className="flex items-center justify-center h-full">
                        <p className="text-gray-400">No citation data available.</p>
                    </div>
                )}
            e</div>
        </div>
    )
}